import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DayPoint } from '../../core/models';

const W = 640;
const H = 180;
const PAD = { l: 24, r: 12, t: 12, b: 26 };

/** Линейный график «Динамика задач» — чистый SVG. */
@Component({
  selector: 'app-line-chart',
  template: `
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="label()">
      @for (g of grid(); track g.y) {
        <line class="grid" [attr.x1]="PAD.l" [attr.x2]="W - PAD.r" [attr.y1]="g.y" [attr.y2]="g.y" />
        <text class="axis" [attr.x]="PAD.l - 8" [attr.y]="g.y + 4" text-anchor="end">{{ g.v }}</text>
      }
      <path class="area" [attr.d]="area()" />
      <path class="line" [attr.d]="line()" />
      @for (p of pts(); track $index) {
        <circle class="dot" [attr.cx]="p.x" [attr.cy]="p.y" r="4"><title>{{ p.label }}: {{ p.v }}</title></circle>
        <text class="axis" [attr.x]="p.x" [attr.y]="H - 6" text-anchor="middle">{{ p.label }}</text>
      }
    </svg>
  `,
  styles: `
    svg {
      width: 100%;
      height: auto;
      overflow: visible;
      font-family: var(--font-sans);
    }
    .grid {
      stroke: var(--chart-grid);
    }
    .axis {
      fill: var(--color-text-faint);
      font-size: var(--fs-2xs);
    }
    .area {
      fill: var(--chart-fill);
    }
    .line {
      fill: none;
      stroke: var(--chart-line);
      stroke-width: 2;
    }
    .dot {
      fill: var(--color-surface);
      stroke: var(--chart-line);
      stroke-width: 1.5;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineChartComponent {
  readonly data = input.required<DayPoint[]>();
  readonly label = input('График');

  protected readonly W = W;
  protected readonly H = H;
  protected readonly PAD = PAD;

  private readonly max = computed(() => Math.max(4, ...this.data().map((d) => d.value)));

  protected readonly pts = computed(() => {
    const d = this.data();
    const step = (W - PAD.l - PAD.r - 16) / Math.max(1, d.length - 1);
    return d.map((p, i) => ({
      x: PAD.l + 8 + i * step,
      y: PAD.t + (1 - p.value / this.max()) * (H - PAD.t - PAD.b),
      v: p.value,
      label: p.label,
    }));
  });

  protected readonly grid = computed(() => {
    const m = this.max();
    return [0, 0.5, 1].map((k) => ({ v: Math.round(m * k), y: PAD.t + (1 - k) * (H - PAD.t - PAD.b) }));
  });

  protected readonly line = computed(() => this.pts().map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(''));
  protected readonly area = computed(() => {
    const p = this.pts();
    if (!p.length) return '';
    const base = H - PAD.b;
    return `${this.line()}L${p.at(-1)!.x},${base}L${p[0].x},${base}Z`;
  });
}
