import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { countUp, gsap } from './motion/motion';

/** KPI-плитка: подпись, крупное число, пояснение. */
@Component({
  selector: 'app-kpi-card',
  template: `
    <p class="label">{{ label() }}</p>
    <p class="value" [class.value--good]="tone() === 'good'" [class.value--bad]="tone() === 'bad'">{{ shown() }}</p>
    <p class="hint">{{ hint() }}</p>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--sp-4);
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      background: var(--color-surface);
    }
    .label {
      color: var(--color-text);
      font-size: var(--fs-xs);
    }
    .value {
      margin: var(--sp-2) 0 var(--sp-1);
      color: var(--color-text-strong);
      font-size: var(--fs-2xl);
      font-weight: var(--fw-semibold);
      line-height: 1;
    }
    .value--good {
      color: var(--c-success);
    }
    .value--bad {
      color: var(--c-danger);
    }
    .hint {
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly hint = input('');
  readonly tone = input<'neutral' | 'good' | 'bad'>('neutral');

  /** Отображаемое значение: числа внутри «плавно досчитываются» до нового значения. */
  protected readonly shown = signal('');
  private prev: number[] = [];

  constructor() {
    let tween: gsap.core.Tween | null = null;
    inject(DestroyRef).onDestroy(() => tween?.kill());

    effect(() => {
      const text = String(this.value());
      untracked(() => {
        tween?.kill();
        tween = countUp(text, (v) => this.shown.set(v), this.prev);
        this.prev = (text.match(/\d+/g) ?? []).map(Number);
      });
    });
  }
}
