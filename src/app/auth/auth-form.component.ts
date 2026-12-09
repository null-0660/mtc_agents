import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { AuthMode } from '../core/services/start.service';

export interface AuthFormValue {
  name: string;
  email: string;
  password: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

/** Форма входа / регистрации: поля, проверка, ошибка бэкенда. Без запросов. */
@Component({
  selector: 'app-auth-form',
  template: `
    <form class="form" (submit)="submit($event)" novalidate>
      @if (mode() === 'register') {
        <label class="field">
          <span class="field__label">Имя</span>
          <input
            class="input input--tall"
            name="name"
            autocomplete="name"
            maxlength="40"
            placeholder="Например, Алексей"
            [value]="name()"
            (input)="name.set($any($event.target).value)"
            [attr.aria-invalid]="touched() && !nameOk()"
          />
          @if (touched() && !nameOk()) {
            <span class="hint hint--error">Минимум 2 символа</span>
          }
        </label>
      }
      <label class="field">
        <span class="field__label">Email</span>
        <input
          class="input input--tall"
          type="email"
          name="email"
          autocomplete="email"
          placeholder="you@company.ru"
          [value]="email()"
          (input)="email.set($any($event.target).value)"
          [attr.aria-invalid]="touched() && !emailOk()"
        />
        @if (touched() && !emailOk()) {
          <span class="hint hint--error">Проверьте адрес почты</span>
        }
      </label>
      <label class="field">
        <span class="field__label">Пароль</span>
        <input
          class="input input--tall"
          type="password"
          name="password"
          [attr.autocomplete]="mode() === 'register' ? 'new-password' : 'current-password'"
          [value]="password()"
          (input)="password.set($any($event.target).value)"
          [attr.aria-invalid]="touched() && !passwordOk()"
        />
        <span class="hint" [class.hint--error]="touched() && !passwordOk()">Не меньше {{ min }} символов</span>
      </label>

      @if (error(); as e) {
        <p class="error" role="alert">{{ e }}</p>
      }

      <button type="submit" class="btn btn--primary btn--block btn--tall" [disabled]="pending()">
        @if (pending()) {
          Подождите…
        } @else {
          {{ mode() === 'register' ? 'Создать аккаунт →' : 'Войти →' }}
        }
      </button>
    </form>
  `,
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .input--tall,
    .btn--tall {
      height: 48px;
      font-size: var(--fs-base);
    }
    .hint {
      font-size: var(--fs-xs);
      color: var(--color-text-faint);
    }
    .hint--error,
    .error {
      color: var(--c-danger);
    }
    .error {
      padding: var(--sp-3);
      border-radius: var(--r-sm);
      background: var(--c-danger-soft);
      font-size: var(--fs-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthFormComponent {
  readonly mode = input<AuthMode>('login');
  readonly pending = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<AuthFormValue>();

  protected readonly min = MIN_PASSWORD;
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly touched = signal(false);

  protected readonly nameOk = computed(() => this.mode() === 'login' || this.name().trim().length >= 2);
  protected readonly emailOk = computed(() => EMAIL_RE.test(this.email().trim()));
  protected readonly passwordOk = computed(() => this.password().length >= MIN_PASSWORD);

  protected submit(e: Event): void {
    e.preventDefault();
    this.touched.set(true);
    if (!this.nameOk() || !this.emailOk() || !this.passwordOk() || this.pending()) return;
    this.submitted.emit({ name: this.name().trim(), email: this.email().trim(), password: this.password() });
  }
}
