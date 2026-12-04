import { Injectable, signal } from '@angular/core';

/** Открывает модалку «Как вас зовут?» из любого места («Попробовать», guard). */
@Injectable({ providedIn: 'root' })
export class StartService {
  readonly isOpen = signal(false);
  /** Куда перейти после создания сессии. */
  readonly next = signal('/workspace/chat');

  open(next = '/workspace/chat'): void {
    this.next.set(next.startsWith('/workspace') ? next : '/workspace/chat');
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }
}
