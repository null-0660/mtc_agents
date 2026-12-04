import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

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
          cx="60"
          cy="60"
          [attr.r]="R"
          [style.stroke]="'var(' + s.colorVar + ')'"
          [attr.stroke-dasharray]="s.len + ' ' + (C - s.len)"
          [attr.stroke-dashoffset]="-s.offset"
        ><title>{{ s.label }}: {{ s.value }}</title></circle>
      }
      <text x="60" y="60" class="total" text-anchor="middle">{{ total() }}</text>
      <text x="60" y="76" class="cap" text-anchor="middle">{{ caption() }}</text>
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
      transition: stroke-dasharray var(--dur-slow) var(--ease-out);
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
