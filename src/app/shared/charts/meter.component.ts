import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Строка «подпись — значение» + тонкая полоса (качество, нагрузка, агенты). */
@Component({
  selector: 'app-meter',
  template: `
    <div class="row">
      <span class="label">{{ label() }}</span>
      <span class="value">{{ valueText() }}</span>
    </div>
    <div class="progress" role="progressbar" [attr.aria-valuenow]="pct()" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="label()">
      <div class="progress__bar" [style.width.%]="pct()" [style.background]="'var(' + colorVar() + ')'"></div>
      @if (target() !== null) {
        <span class="target" [style.left.%]="target()" title="Цель"></span>
      }
    </div>
    @if (hint()) {
      <p class="hint">{{ hint() }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-2);
      margin-bottom: var(--sp-1);
      font-size: var(--fs-xs);
    }
    .label {
      color: var(--color-text);
    }
    .value {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
    }
    .progress {
      position: relative;
      overflow: visible;
    }
    .target {
      position: absolute;
      top: -3px;
      width: 2px;
      height: 10px;
      border-radius: var(--r-pill);
      background: var(--color-text-strong);
    }
    .hint {
      margin-top: var(--sp-1);
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeterComponent {
  readonly label = input.required<string>();
  readonly valueText = input.required<string>();
  /** 0..100 */
  readonly pct = input.required<number>();
  readonly colorVar = input('--color-primary');
  /** Отметка цели, 0..100 */
  readonly target = input<number | null>(null);
  readonly hint = input('');
}
