import { ChangeDetectionStrategy, Component, effect, input, output } from '@angular/core';

/** Базовая модалка: оверлей, Esc, клик мимо, блокировка скролла. */
@Component({
  selector: 'app-modal',
  template: `
    @if (open()) {
      <div class="overlay" (click)="closed.emit()"></div>
      <div class="dialog" role="dialog" aria-modal="true" [attr.aria-labelledby]="labelledBy()" [style.max-width.px]="width()">
        <button type="button" class="close btn btn--ghost btn--icon" aria-label="Закрыть" (click)="closed.emit()">✕</button>
        <ng-content />
      </div>
    }
  `,
  styleUrl: './modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open() && closed.emit()' },
})
export class ModalComponent {
  readonly open = input(false);
  readonly labelledBy = input<string>();
  readonly width = input(440);
  readonly closed = output<void>();

  constructor() {
    effect(() => {
      document.body.style.overflow = this.open() ? 'hidden' : '';
    });
  }
}
