import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Observable } from 'rxjs';
import { GithubApi, SettingsApi } from '../../core/api';
import { apiErrorMessage } from '../../core/api/http/api-error';
import { GithubRepo, GithubSettings, Settings } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';

/** «GitHub»: подключение по Personal Access Token, выбор репозитория, отключение. */
@Component({
  selector: 'app-github-section',
  template: `
    <section class="section" aria-labelledby="gh-title">
      <div class="head">
        <div>
          <h2 id="gh-title" class="title">GitHub</h2>
          <p class="desc">Агенты сохраняют код в репозиторий, а задачи можно импортировать из Issues.</p>
        </div>
        @if (github().connected) {
          <span class="saved">✓ {{ github().login }}</span>
        }
      </div>

      @if (!available()) {
        <p class="note">
          В локальном режиме (без бэкенда) GitHub не подключается: агенты работают в браузере, код никуда не сохраняется.
        </p>
      } @else if (github().connected) {
        <label class="field">
          <span class="field__label">Репозиторий по умолчанию</span>
          <select class="input" name="repo" (change)="pickRepo($any($event.target).value)">
            <option value="" [selected]="!repo()">— командный репозиторий —</option>
            @if (repo() && !hasRepo(repo())) {
              <option [value]="repo()" selected>{{ repo() }}</option>
            }
            @for (r of repos(); track r.fullName) {
              <option [value]="r.fullName" [selected]="r.fullName === repo()">{{ r.fullName }}{{ r.private ? ' · private' : '' }}</option>
            }
          </select>
          <span class="hint">Отсюда берутся Issues для импорта и сюда агенты сохраняют код.</span>
        </label>
        @if (repo()) {
          <label class="field">
            <span class="field__label">Ветка для кода</span>
            <select class="input" name="branch" (change)="branch.set($any($event.target).value)">
              <option value="" [selected]="!branch()">— своя ветка agent/TRI-… на каждую задачу —</option>
              @if (branch() && !branches().includes(branch())) {
                <option [value]="branch()" selected>{{ branch() }}</option>
              }
              @for (b of branches(); track b) {
                <option [value]="b" [selected]="b === branch()">{{ b }}</option>
              }
            </select>
            <span class="hint">Своя ветка на задачу безопаснее: основная ветка не меняется, пока вы не примете работу.</span>
          </label>
        }
        @if (error(); as e) {
          <p class="status status--error" role="alert">{{ e }}</p>
        }
        <div class="row">
          <button type="button" class="btn btn--primary" [disabled]="busy() || !dirty()" (click)="saveRepo()">
            Сохранить
          </button>
          <button type="button" class="btn btn--danger" [disabled]="busy()" (click)="disconnect()">Отключить</button>
        </div>
      } @else {
        <form class="connect" (submit)="connect($event)">
          <label class="field">
            <span class="field__label">Personal Access Token</span>
            <input class="input" type="password" name="token" autocomplete="off" placeholder="ghp_… или github_pat_…"
                   [value]="token()" (input)="token.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span class="field__label">Репозиторий (необязательно)</span>
            <input class="input" name="repo" autocomplete="off" placeholder="owner/name"
                   [value]="repo()" (input)="repo.set($any($event.target).value)" />
          </label>
          <p class="hint">
            Создайте токен в GitHub → Settings → Developer settings → Personal access tokens.
            Classic: права <b>repo</b>. Fine-grained: <b>Contents</b> и <b>Issues</b> — чтение и запись.
            Токен хранится в зашифрованном виде и не показывается.
          </p>
          @if (error(); as e) {
            <p class="status status--error" role="alert">{{ e }}</p>
          }
          <div class="row">
            <button type="submit" class="btn btn--primary" [disabled]="busy() || token().trim().length < 10">Подключить</button>
          </div>
        </form>
      }
    </section>
  `,
  styleUrl: './settings-section.scss',
  styles: `
    .connect {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .hint b {
      color: var(--color-text);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GithubSectionComponent {
  readonly github = input.required<GithubSettings>();
  readonly available = input(true);
  readonly changed = output<Settings>();

  private readonly settings = inject(SettingsApi);
  private readonly gh = inject(GithubApi);
  private readonly toast = inject(ToastService);

  protected readonly token = signal('');
  protected readonly repo = signal('');
  protected readonly repos = signal<GithubRepo[]>([]);
  protected readonly branch = signal('');
  protected readonly branches = signal<string[]>([]);
  protected readonly dirty = computed(
    () => this.repo() !== (this.github().repo ?? '') || this.branch() !== (this.github().branch ?? ''),
  );
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const g = this.github();
      const on = this.available();
      untracked(() => {
        this.repo.set(g.repo ?? '');
        this.branch.set(g.branch ?? '');
        this.token.set('');
        if (g.connected && on) {
          this.loadRepos();
          if (g.repo) this.loadBranches(g.repo);
        }
      });
    });
  }

  protected hasRepo(name: string): boolean {
    return this.repos().some((r) => r.fullName === name);
  }

  protected connect(e: Event): void {
    e.preventDefault();
    this.run(this.settings.connectGithub(this.token().trim(), this.repo().trim() || undefined), 'GitHub подключён');
  }

  protected pickRepo(name: string): void {
    this.repo.set(name);
    this.branch.set('');
    this.branches.set([]);
    if (name) this.loadBranches(name);
  }

  protected saveRepo(): void {
    this.run(this.settings.setGithubRepo(this.repo(), this.branch() || null), 'Настройки GitHub сохранены');
  }

  protected disconnect(): void {
    if (!confirm('Отключить GitHub? Токен будет удалён с сервера.')) return;
    this.run(this.settings.disconnectGithub(), 'GitHub отключён');
  }

  private loadBranches(repo: string): void {
    this.gh.branches(repo).subscribe({
      next: (list) => {
        if (this.repo() === repo) this.branches.set(list);
      },
      error: () => this.branches.set([]),
    });
  }

  private loadRepos(): void {
    this.gh.repos().subscribe({
      next: (list) => this.repos.set(list),
      error: (e: unknown) => this.error.set(apiErrorMessage(e)),
    });
  }

  private run(req: Observable<Settings>, done: string): void {
    this.busy.set(true);
    this.error.set(null);
    req.subscribe({
      next: (s) => {
        this.busy.set(false);
        this.changed.emit(s);
        this.toast.show(done, 'success');
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(e));
      },
    });
  }
}
