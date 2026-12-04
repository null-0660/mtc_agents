import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../core/services/toast.service';

@Component({
  selector: 'app-toasts',
  template: `
    @for (t of toast.toasts(); track t.id) {
      <div class="toast" [class]="'toast toast--' + t.kind" role="status">
        <span>{{ t.text }}</span>
        <button type="button" class="x" aria-label="Закрыть" (click)="toast.dismiss(t.id)">✕</button>
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      right: var(--sp-6);
      bottom: var(--sp-6);
      z-index: var(--z-toast);
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      max-width: min(420px, calc(100vw - var(--sp-8)));
    }
    .toast {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) var(--sp-4);
      border-radius: var(--r-md);
      background: var(--color-primary);
      color: var(--color-text-inverse);
      font-size: var(--fs-md);
      box-shadow: var(--shadow-md);
      animation: rise var(--dur-base) var(--ease-out);
    }
    .toast--success {
      background: var(--c-success);
    }
    .toast--error {
      background: var(--c-danger);
    }
    .x {
      margin-left: auto;
      border: 0;
      background: none;
      color: inherit;
      opacity: 0.7;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastsComponent {
  protected readonly toast = inject(ToastService);
}
