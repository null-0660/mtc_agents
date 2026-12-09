import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SessionService } from '../../core/services/session.service';
import { ToastService } from '../../core/services/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { SessionMenuComponent } from '../../shared/session-menu/session-menu.component';

/** «Аккаунт»: кто вошёл; local — имя и файлы сессии, http — выход из аккаунта. */
@Component({
  selector: 'app-account-section',
  imports: [AvatarComponent, SessionMenuComponent],
  template: `
    @if (auth.author(); as a) {
      <section class="section" aria-labelledby="account-title">
        <div class="who">
          <app-avatar [initials]="a.initials" [name]="a.name" [size]="48" />
          <div>
            <h2 id="account-title" class="title">{{ a.name }}</h2>
            <p class="desc">
              @if (auth.isHttp) {
                {{ auth.user()?.email }}
              } @else {
                Сессия в этом браузере · {{ session.tasks().length }} задач
              }
            </p>
          </div>
        </div>

        @if (auth.isHttp) {
          <div class="row">
            <button type="button" class="btn btn--outline" (click)="logout()">Выйти из аккаунта</button>
          </div>
        } @else {
          <form class="rename" (submit)="rename($event)">
            <label class="field">
              <span class="field__label">Имя (подписывает задачи и решения)</span>
              <input class="input" name="name" maxlength="40" [value]="name()" (input)="name.set($any($event.target).value)" />
            </label>
            <button type="submit" class="btn btn--secondary" [disabled]="name().trim().length < 2 || name() === a.name">
              Сохранить
            </button>
          </form>
          <div>
            <p class="eyebrow">Файл сессии</p>
            <app-session-menu [inline]="true" />
          </div>
          <div class="row">
            <button type="button" class="btn btn--danger" (click)="end()">Завершить сессию</button>
          </div>
        }
      </section>
    }
  `,
  styleUrl: './settings-section.scss',
  styles: `
    .who {
      display: flex;
      align-items: center;
      gap: var(--sp-4);
    }
    .rename {
      display: flex;
      align-items: flex-end;
      gap: var(--sp-3);
      .field {
        flex: 1;
      }
    }
    .eyebrow {
      margin-bottom: var(--sp-2);
    }
    app-session-menu {
      display: block;
    }
    @media (max-width: 640px) {
      .rename {
        flex-direction: column;
        align-items: stretch;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSectionComponent {
  protected readonly auth = inject(AuthService);
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly name = signal('');

  constructor() {
    effect(() => this.name.set(this.auth.author()?.name ?? ''));
  }

  protected rename(e: Event): void {
    e.preventDefault();
    this.session.rename(this.name());
    this.toast.show('Имя обновлено', 'success');
  }

  protected logout(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: () => void this.router.navigateByUrl('/'),
    });
  }

  protected end(): void {
    if (!confirm('Завершить сессию? Задачи в этом браузере будут удалены. Сначала можно «Сохранить сессию».')) return;
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/'));
  }
}
