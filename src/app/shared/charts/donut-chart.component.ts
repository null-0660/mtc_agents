import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { gsap, reducedMotion } from '../motion/motion';

export interface DonutSlice {
  label: string;
  value: number;
  /** CSS-переменная цвета, например --chart-1 */
  colorVar: string;
}

const R = 42;
const C = 2 * Math.PI * R;

/** Кольцевая диаграмма «Задачи по специализациям». */
@Component({
  selector: 'app-donut-chart',
  template: `
    <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="caption()">
      <circle class="track" cx="60" cy="60" [attr.r]="R" />
      @for (s of arcs(); track s.label) {
        <circle
          class="arc"
          [class.arc--on]="active() === s.label"
          [class.arc--dim]="active() && active() !== s.label"
          (pointerenter)="active.set(s.label)"
          (pointerleave)="active.set(null)"
          cx="60"
          cy="60"
          [attr.r]="R"
          [style.stroke]="'var(' + s.colorVar + ')'"
          [attr.stroke-dasharray]="s.len + ' ' + (C - s.len)"
          [attr.stroke-dashoffset]="-s.offset"
        ><title>{{ s.label }}: {{ s.value }}</title></circle>
      }
      <g class="center">
        <text x="60" y="60" class="total" text-anchor="middle">{{ shown().value }}</text>
        <text x="60" y="76" class="cap" text-anchor="middle">{{ shown().label }}</text>
      </g>
    </svg>
  `,
  styles: `
    svg {
      width: 100%;
      height: auto;
      font-family: var(--font-sans);
    }
    .track {
      fill: none;
      stroke: var(--color-border);
      stroke-width: 12;
    }
    .arc {
      fill: none;
      stroke-width: 12;
      transform: rotate(-90deg);
      transform-origin: 60px 60px;
      cursor: pointer;
      transition:
        stroke-width var(--dur-fast) var(--ease-out),
        opacity var(--dur-fast) var(--ease-out);
    }
    .arc--on {
      stroke-width: 16;
    }
    .arc--dim {
      opacity: 0.35;
    }
    .center {
      pointer-events: none;
    }
    .total {
      fill: var(--color-text-strong);
      font-size: var(--fs-2xl);
      font-weight: var(--fw-semibold);
    }
    .cap {
      fill: var(--color-text-muted);
      font-size: var(--fs-2xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DonutChartComponent {
  readonly slices = input.required<DonutSlice[]>();
  readonly caption = input('задач');

  protected readonly R = R;
  protected readonly C = C;
  /** Наведённый сегмент — в центре его число и подпись. */
  protected readonly active = signal<string | null>(null);
  protected readonly shown = computed(() => {
    const s = this.slices().find((x) => x.label === this.active());
    return s ? { value: s.value, label: s.label } : { value: this.total(), label: this.caption() };
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;
    afterNextRender(() => {
      if (reducedMotion()) return;
      // Кольцо «раскручивается»: каждый сегмент дорастает до своей доли по очереди.
      ctx = gsap.context(() => {
        gsap.from('.arc', { strokeDasharray: `0 ${C}`, duration: 1.1, ease: 'power3.out', stagger: 0.18, clearProps: 'strokeDasharray' });
        gsap.from('svg', { rotation: -90, scale: 0.85, transformOrigin: '50% 50%', duration: 1.2, ease: 'expo.out', clearProps: 'transform' });
        gsap.from('.center', { opacity: 0, duration: 0.6, delay: 0.5 });
      }, host);
    });
    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }

  protected readonly total = computed(() => this.slices().reduce((n, s) => n + s.value, 0));
  protected readonly arcs = computed(() => {
    const total = this.total() || 1;
    let offset = 0;
    return this.slices().map((s) => {
      const len = (s.value / total) * C;
      const arc = { ...s, len: Math.max(0, len - 2), offset };
      offset += len;
      return arc;
    });
  });
}
