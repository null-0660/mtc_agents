import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { apiErrorMessage } from '../core/api/http/api-error';
import { safeReturnUrl } from '../core/guards/session.guard';
import { User } from '../core/models';
import { AuthService } from '../core/services/auth.service';
import { AuthMode } from '../core/services/start.service';
import { AuthFormComponent, AuthFormValue } from './auth-form.component';

/** /login[?mode=register&returnUrl=…] — вход и регистрация (только режим http). */
@Component({
  selector: 'app-login-page',
  imports: [RouterLink, AuthFormComponent],
  template: `
    <section class="wrap">
      <div class="card glass">
        <p class="eyebrow">Рабочее пространство TRINITY</p>
        <h1 class="title">{{ isRegister() ? 'Создайте аккаунт' : 'Вход' }}</h1>
        <p class="lead">
          @if (isRegister()) {
            Задачи, отчёты агентов и решения «Принять» будут подписаны вашим именем. Контрольные задачи команды появятся
            сразу после регистрации.
          } @else {
            Войдите, чтобы продолжить работу с командой агентов.
          }
        </p>

        <div class="tabs" role="tablist" aria-label="Вход или регистрация">
          <a role="tab" class="tab" [class.is-active]="!isRegister()" [attr.aria-selected]="!isRegister()"
             routerLink="/login" [queryParams]="{ returnUrl: returnUrl() }" replaceUrl>Вход</a>
          <a role="tab" class="tab" [class.is-active]="isRegister()" [attr.aria-selected]="isRegister()"
             routerLink="/login" [queryParams]="{ mode: 'register', returnUrl: returnUrl() }" replaceUrl>Регистрация</a>
        </div>

        <app-auth-form [mode]="authMode()" [pending]="pending()" [error]="error()" (submitted)="submit($event)" />

        <p class="note">Пароль хранится только в виде хеша, сессия — в защищённой cookie на 7 дней.</p>
      </div>
    </section>
  `,
  styles: `
    .wrap {
      display: flex;
      align-items: center;
      min-height: calc(100dvh - var(--landing-header-h));
      padding: var(--sp-10) var(--landing-gutter);
    }
    .glass {
      width: 100%;
      max-width: 440px;
      margin-left: var(--sp-16);
      padding: var(--sp-8);
      border-radius: var(--r-xl);
      background: var(--color-bg-glass);
      backdrop-filter: blur(10px);
      box-shadow: var(--shadow-md);
    }
    .title {
      margin-top: var(--sp-2);
      font-size: var(--fs-2xl);
    }
    .lead {
      margin-top: var(--sp-2);
      color: var(--color-text-muted);
      line-height: var(--lh-relaxed);
    }
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-1);
      margin: var(--sp-6) 0;
      padding: var(--sp-1);
      border-radius: var(--r-sm);
      background: var(--color-surface-accent);
    }
    .tab {
      padding: var(--sp-2);
      border-radius: var(--r-xs);
      text-align: center;
      font-size: var(--fs-md);
      font-weight: var(--fw-medium);
      color: var(--color-text-muted);
      text-decoration: none;
      &.is-active {
        background: var(--color-surface);
        color: var(--color-text-strong);
        box-shadow: var(--shadow-xs);
      }
    }
    .note {
      margin-top: var(--sp-4);
      font-size: var(--fs-xs);
      color: var(--color-text-faint);
    }
    @media (max-width: 900px) {
      .wrap {
        align-items: flex-end;
        justify-content: center;
      }
      .glass {
        margin: 30vh 0 0;
      }
    }
    @media (max-width: 560px) {
      .glass {
        padding: var(--sp-6) var(--sp-4);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  /** Из query-параметров (withComponentInputBinding). */
  readonly mode = input<string>();
  readonly returnUrlParam = input<string>(undefined, { alias: 'returnUrl' });

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly authMode = computed<AuthMode>(() => (this.mode() === 'register' ? 'register' : 'login'));
  protected readonly isRegister = computed(() => this.authMode() === 'register');
  protected readonly returnUrl = computed(() => safeReturnUrl(this.returnUrlParam()));
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Переключили «Вход / Регистрация» — старая ошибка больше не к месту.
    effect(() => {
      this.authMode();
      this.error.set(null);
    });
  }

  protected submit(v: AuthFormValue): void {
    this.pending.set(true);
    this.error.set(null);
    const req$: Observable<User> = this.isRegister()
      ? this.auth.register(v)
      : this.auth.login({ email: v.email, password: v.password });
    req$.subscribe({
      next: () => void this.router.navigateByUrl(this.returnUrl()),
      error: (e: unknown) => {
        this.pending.set(false);
        this.error.set(apiErrorMessage(e));
      },
    });
  }
}
