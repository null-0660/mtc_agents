import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { APP_CONFIG } from '../config/app-config';

export type AuthMode = 'login' | 'register';

/**
 * «Попробовать» из любого места (кнопки лендинга, guard).
 * local — модалка «Как вас зовут?»; http — экран входа/регистрации /login.
 */
@Injectable({ providedIn: 'root' })
export class StartService {
  private readonly router = inject(Router);
  private readonly isHttp = inject(APP_CONFIG).api === 'http';

  readonly isOpen = signal(false);
  /** Куда перейти после создания сессии. */
  readonly next = signal('/workspace/chat');

  open(next = '/workspace/chat', mode: AuthMode = 'register'): void {
    const target = next.startsWith('/workspace') ? next : '/workspace/chat';
    if (this.isHttp) {
      void this.router.navigate(['/login'], { queryParams: { mode, returnUrl: target } });
      return;
    }
    this.next.set(target);
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }
}
