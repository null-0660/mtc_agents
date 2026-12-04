import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { gsap, reducedMotion } from './motion/motion';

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
    let tween: gsap.core.Tween | undefined;
    inject(DestroyRef).onDestroy(() => tween?.kill());

    effect(() => {
      const text = String(this.value());
      untracked(() => {
        tween?.kill();
        const target = (text.match(/\d+/g) ?? []).map(Number);
        const from = target.map((_, i) => this.prev[i] ?? 0);
        this.prev = target;
        if (reducedMotion() || !target.length || target.every((n, i) => n === from[i])) {
          this.shown.set(text);
          return;
        }
        const state = { p: 0 };
        tween = gsap.to(state, {
          p: 1,
          duration: 1.1,
          ease: 'power3.out',
          onUpdate: () => {
            let i = 0;
            this.shown.set(
              text.replace(/\d+/g, () => {
                const n = from[i] + (target[i] - from[i]) * state.p;
                i++;
                return String(Math.round(n));
              }),
            );
          },
          onComplete: () => this.shown.set(text),
        });
      });
    });
  }
}
