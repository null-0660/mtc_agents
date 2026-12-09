import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { GithubApi, TaskApi } from '../../core/api';
import { apiErrorMessage } from '../../core/api/http/api-error';
import { GithubIssue } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';
import { ModalComponent } from '../../shared/modal/modal.component';
import { IssueRowComponent } from './issue-row.component';

/** «Импорт из GitHub»: Issues репозитория → задача TRINITY (POST /tasks/import). */
@Component({
  selector: 'app-github-import-modal',
  imports: [ModalComponent, IssueRowComponent, RouterLink],
  template: `
    <app-modal [open]="open()" (closed)="closed.emit()" labelledBy="gh-import-title" [width]="640">
      <h2 id="gh-import-title" class="title">Импорт задач из GitHub</h2>
      <p class="lead">Issue станет задачей: метка <b>quality</b> → Analyst, <b>de</b> → Data Engineer, <b>ml</b> → ML Engineer.</p>

      @if (!gh.available) {
        <p class="note">
          Импорт из GitHub работает только с бэкендом. Сейчас TRINITY запущен в локальном режиме — задачи можно ставить в чате.
        </p>
      } @else {
        <form class="repo" (submit)="load($event)">
          <input class="input" name="repo" placeholder="owner/name — по умолчанию из настроек" aria-label="Репозиторий"
                 [value]="repo()" (input)="repo.set($any($event.target).value)" />
          <button type="submit" class="btn btn--outline" [disabled]="loading()">Показать</button>
        </form>

        @if (error(); as e) {
          <p class="error" role="alert">{{ e }}</p>
          <a routerLink="/workspace/settings" class="link" (click)="closed.emit()">Подключить GitHub в настройках →</a>
        } @else if (loading()) {
          <p class="muted">Загружаем Issues…</p>
        } @else {
          <div class="list">
            @for (i of issues(); track i.number) {
              <app-issue-row [issue]="i" [busy]="importing() === i.number" (import)="importIssue($event)" />
            } @empty {
              <p class="muted">Открытых Issues нет.</p>
            }
          </div>
        }
      }
    </app-modal>
  `,
  styles: `
    .title {
      font-size: var(--fs-xl);
    }
    .lead {
      margin-top: var(--sp-2);
      color: var(--color-text-muted);
      font-size: var(--fs-md);
    }
    .note {
      margin-top: var(--sp-4);
      padding: var(--sp-3);
      border-radius: var(--r-sm);
      background: var(--color-surface-soft);
      color: var(--color-text-muted);
    }
    .repo {
      display: flex;
      gap: var(--sp-2);
      margin: var(--sp-4) 0 var(--sp-2);
    }
    .list {
      max-height: 50vh;
      overflow-y: auto;
    }
    .muted {
      padding: var(--sp-4) 0;
    }
    .error {
      margin: var(--sp-3) 0 var(--sp-2);
      color: var(--c-danger);
    }
    .link {
      font-size: var(--fs-md);
      text-decoration: underline;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GithubImportModalComponent {
  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly gh = inject(GithubApi);
  private readonly tasks = inject(TaskApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly repo = signal('');
  protected readonly issues = signal<GithubIssue[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly importing = signal<number | null>(null);

  constructor() {
    effect(() => {
      if (this.open() && this.gh.available) this.fetch();
    });
  }

  protected load(e: Event): void {
    e.preventDefault();
    this.fetch();
  }

  protected importIssue(issue: GithubIssue): void {
    this.importing.set(issue.number);
    const repo = this.repo().trim() || undefined;
    this.tasks.importFromGithub({ repo, number: issue.number }).subscribe({
      next: (task) => {
        this.importing.set(null);
        this.toast.show(`Задача ${task.id} создана из Issue #${issue.number}`, 'success');
        this.closed.emit();
        void this.router.navigate(['/workspace/task', task.id]);
      },
      error: () => this.importing.set(null), // текст ошибки показал apiErrorInterceptor
    });
  }

  private fetch(): void {
    this.loading.set(true);
    this.error.set(null);
    this.gh.issues(this.repo().trim() || undefined).subscribe({
      next: (list) => {
        this.issues.set(list);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.error.set(apiErrorMessage(e));
        this.loading.set(false);
      },
    });
  }
}
