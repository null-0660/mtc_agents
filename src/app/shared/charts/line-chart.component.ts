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
import { DayPoint } from '../../core/models';
import { gsap, reducedMotion } from '../motion/motion';

const W = 640;
const H = 200;
const PAD = { l: 28, r: 16, t: 28, b: 28 };

let uid = 0;

/** Плавная кривая через точки (Catmull-Rom → кубические Безье). */
function smooth(p: { x: number; y: number }[]): string {
  if (!p.length) return '';
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[i + 2] ?? p2;
    const t = 0.18;
    // Контрольные точки не выходят за высоту отрезка — кривая не «проваливается» ниже нуля.
    const lo = Math.min(p1.y, p2.y);
    const hi = Math.max(p1.y, p2.y);
    const c1y = Math.min(hi, Math.max(lo, p1.y + (p2.y - p0.y) * t));
    const c2y = Math.min(hi, Math.max(lo, p2.y - (p3.y - p1.y) * t));
    d += `C${p1.x + (p2.x - p0.x) * t},${c1y} ${p2.x - (p3.x - p1.x) * t},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

/**
 * «Динамика задач»: плавная кривая с градиентной заливкой. При появлении линия «рисуется»,
 * точки выскакивают; при наведении — направляющая и подсказка со значением дня.
 */
@Component({
  selector: 'app-line-chart',
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + W + ' ' + H"
      role="img"
      [attr.aria-label]="label()"
      (pointermove)="hover($event)"
      (pointerleave)="active.set(-1)"
    >
      <defs>
        <linearGradient [attr.id]="gradId" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" class="stop-top" />
          <stop offset="100%" class="stop-bottom" />
        </linearGradient>
      </defs>

      @for (g of grid(); track g.y) {
        <line class="grid" [attr.x1]="PAD.l" [attr.x2]="W - PAD.r" [attr.y1]="g.y" [attr.y2]="g.y" />
        <text class="axis" [attr.x]="PAD.l - 8" [attr.y]="g.y + 4" text-anchor="end">{{ g.v }}</text>
      }

      <path class="area" [attr.d]="area()" [attr.fill]="'url(#' + gradId + ')'" />
      <path class="line" [attr.d]="line()" />

      @if (active() >= 0) {
        <line class="guide" [attr.x1]="pts()[active()].x" [attr.x2]="pts()[active()].x" [attr.y1]="PAD.t - 8" [attr.y2]="H - PAD.b" />
      }

      @for (p of pts(); track $index; let i = $index; let last = $last) {
        <g class="pt" [class.pt--on]="active() === i" [class.pt--peak]="i === peak()" [class.pt--last]="last">
          <circle class="halo" [attr.cx]="p.x" [attr.cy]="p.y" r="12" />
          <circle class="dot" [attr.cx]="p.x" [attr.cy]="p.y" r="4.5" />
        </g>
        <text class="axis" [class.axis--on]="active() === i" [attr.x]="p.x" [attr.y]="H - 8" text-anchor="middle">{{ p.label }}</text>
      }

      @if (active() >= 0) {
        @let p = pts()[active()];
        <g class="tip" [attr.transform]="'translate(' + tipX(p.x) + ',' + (p.y - 38) + ')'">
          <rect x="-34" y="0" width="68" height="26" rx="8" />
          <text x="0" y="17" text-anchor="middle">{{ p.v }} {{ word(p.v) }}</text>
        </g>
      }
    </svg>
  `,
  styles: `
    svg {
      width: 100%;
      height: auto;
      overflow: visible;
      font-family: var(--font-sans);
      touch-action: pan-y;
    }
    .grid {
      stroke: var(--chart-grid);
      stroke-dasharray: 3 5;
    }
    .axis {
      fill: var(--color-text-faint);
      font-size: var(--fs-2xs);
      transition: fill var(--dur-fast) var(--ease-out);
    }
    .axis--on {
      fill: var(--color-text-strong);
      font-weight: var(--fw-semibold);
    }
    .stop-top {
      stop-color: var(--chart-line);
      stop-opacity: 0.28;
    }
    .stop-bottom {
      stop-color: var(--chart-line);
      stop-opacity: 0;
    }
    .line {
      fill: none;
      stroke: var(--chart-line);
      stroke-width: 2.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .guide {
      stroke: var(--chart-line);
      stroke-opacity: 0.35;
      stroke-dasharray: 4 4;
    }
    .pt {
      transform-box: fill-box;
      transform-origin: center;
    }
    .halo {
      fill: var(--chart-line);
      opacity: 0;
      transition: opacity var(--dur-fast) var(--ease-out);
    }
    .dot {
      fill: var(--color-surface);
      stroke: var(--chart-line);
      stroke-width: 2;
      transition: r var(--dur-fast) var(--ease-out);
    }
    .pt--peak .dot,
    .pt--last .dot {
      fill: var(--chart-line);
    }
    .pt--on .halo {
      opacity: 0.15;
    }
    .pt--on .dot {
      r: 6;
    }
    .tip rect {
      fill: var(--c-ink-900);
    }
    .tip text {
      fill: var(--color-surface);
      font-size: var(--fs-xs);
      font-weight: var(--fw-semibold);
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
  protected readonly gradId = `line-grad-${++uid}`;
  protected readonly active = signal(-1);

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

  /** Самый загруженный день — точка закрашена. */
  protected readonly peak = computed(() => {
    const d = this.data();
    return d.reduce((best, p, i) => (p.value > d[best].value ? i : best), 0);
  });

  protected readonly grid = computed(() => {
    const m = this.max();
    return [0, 0.5, 1].map((k) => ({ v: Math.round(m * k), y: PAD.t + (1 - k) * (H - PAD.t - PAD.b) }));
  });

  protected readonly line = computed(() => smooth(this.pts()));
  protected readonly area = computed(() => {
    const p = this.pts();
    if (!p.length) return '';
    const base = H - PAD.b;
    return `${this.line()}L${p.at(-1)!.x},${base}L${p[0].x},${base}Z`;
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      ctx = gsap.context(() => {
        const path = host.querySelector<SVGPathElement>('.line')!;
        const len = path.getTotalLength();
        gsap
          .timeline({ defaults: { ease: 'power3.out' } })
          .fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut', clearProps: 'strokeDasharray,strokeDashoffset' })
          .from('.area', { opacity: 0, duration: 1 }, 0.5)
          .from('.pt', { scale: 0, duration: 0.5, stagger: 0.08, ease: 'back.out(3)' }, 0.3);
      }, host);
    });
    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }

  /** Ближайшая к курсору точка по горизонтали. */
  protected hover(e: PointerEvent): void {
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const pts = this.pts();
    let best = -1;
    let dist = Infinity;
    pts.forEach((p, i) => {
      const d = Math.abs(p.x - x);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    this.active.set(best);
  }

  /** Подсказка не вылезает за края графика. */
  protected tipX(x: number): number {
    return Math.min(W - 34, Math.max(34, x));
  }

  protected word(n: number): string {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'задача';
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'задачи';
    return 'задач';
  }
}
