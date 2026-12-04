import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { ToastService } from '../../core/services/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal/modal.component';
import { SessionMenuComponent } from '../../shared/session-menu/session-menu.component';

/** «Личный кабинет»: имя, файлы сессии, завершение сессии. */
@Component({
  selector: 'app-settings-modal',
  imports: [ModalComponent, AvatarComponent, SessionMenuComponent],
  template: `
    <app-modal [open]="open()" (closed)="closed.emit()" labelledBy="settings-title" [width]="480">
      @if (session.user(); as u) {
        <div class="who">
          <app-avatar [initials]="u.initials" [name]="u.name" [size]="48" />
          <div>
            <h2 id="settings-title" class="title">{{ u.name }}</h2>
            <p class="muted">Сессия в этом браузере · {{ session.tasks().length }} задач</p>
          </div>
        </div>

        <form class="rename" (submit)="rename($event)">
          <label class="field">
            <span class="field__label">Имя (подписывает задачи и решения)</span>
            <input class="input" name="name" maxlength="40" [value]="name()" (input)="name.set($any($event.target).value)" />
          </label>
          <button type="submit" class="btn btn--secondary" [disabled]="name().trim().length < 2 || name() === u.name">
            Сохранить
          </button>
        </form>

        <p class="eyebrow section">Файл сессии</p>
        <app-session-menu [inline]="true" />

        <button type="button" class="btn btn--danger btn--block end" (click)="end()">Завершить сессию</button>
      }
    </app-modal>
  `,
  styles: `
    .who {
      display: flex;
      align-items: center;
      gap: var(--sp-4);
    }
    .title {
      font-size: var(--fs-xl);
    }
    .rename {
      display: flex;
      align-items: flex-end;
      gap: var(--sp-3);
      margin-top: var(--sp-6);
    }
    .rename .field {
      flex: 1;
    }
    .rename .btn {
      height: 40px;
    }
    .section {
      margin: var(--sp-6) 0 var(--sp-2);
    }
    app-session-menu {
      display: block;
    }
    .end {
      margin-top: var(--sp-6);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsModalComponent {
  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly name = signal('');

  constructor() {
    effect(() => {
      if (this.open()) this.name.set(this.session.user()?.name ?? '');
    });
  }

  protected rename(e: Event): void {
    e.preventDefault();
    this.session.rename(this.name());
    this.toast.show('Имя обновлено', 'success');
  }

  protected end(): void {
    if (!confirm('Завершить сессию? Задачи в этом браузере будут удалены. Сначала можно «Сохранить сессию».')) return;
    this.closed.emit();
    this.session.end();
    this.router.navigateByUrl('/');
  }
}
