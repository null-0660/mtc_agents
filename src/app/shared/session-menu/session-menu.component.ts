import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config';
import { AuthService } from '../../core/services/auth.service';
import { SessionService } from '../../core/services/session.service';
import { ToastService } from '../../core/services/toast.service';
import { plural } from '../../core/utils/format';

type FileMode = 'load' | 'merge';

/** «Поделиться»: local — файлы сессии; http — пригласить по ссылке и выйти из аккаунта. */
@Component({
  selector: 'app-session-menu',
  imports: [NgTemplateOutlet],
  templateUrl: './session-menu.component.html',
  styleUrl: './session-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocClick($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
})
export class SessionMenuComponent {
  readonly label = input('Поделиться');
  /** inline — список кнопок без выпадашки (в настройках). */
  readonly inline = input(false);

  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('file');

  /** Общее пространство есть только с бэкендом. */
  protected readonly shared = inject(APP_CONFIG).api === 'http';
  protected readonly open = signal(false);
  private mode: FileMode = 'load';

  protected save(): void {
    this.session.download();
    this.toast.show('Сессия сохранена в JSON-файл', 'success');
    this.open.set(false);
  }

  protected pick(mode: FileMode): void {
    this.mode = mode;
    const el = this.fileInput().nativeElement;
    el.value = '';
    el.click();
  }

  protected async onFile(e: Event): Promise<void> {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.open.set(false);
    try {
      if (this.mode === 'load') {
        const n = await this.session.load(file);
        this.toast.show(`Загружено ${n} ${plural(n, ['задача', 'задачи', 'задач'])}`, 'success');
      } else {
        const r = await this.session.merge(file);
        this.toast.show(`Объединено: новых ${r.added}, обновлено ${r.updated}, без изменений ${r.kept}`, 'success', 5000);
      }
    } catch (err) {
      this.toast.show((err as Error).message, 'error', 5000);
    }
  }

  protected async invite(): Promise<void> {
    this.open.set(false);
    const link = new URL('workspace/board', document.baseURI).href;
    try {
      await navigator.clipboard.writeText(link);
      this.toast.show('Ссылка скопирована', 'success');
    } catch {
      this.toast.show(link);
    }
  }

  protected logout(): void {
    this.open.set(false);
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: () => void this.router.navigateByUrl('/'),
    });
  }

  protected onDocClick(e: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
