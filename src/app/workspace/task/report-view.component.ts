import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Report, ReportMetric } from '../../core/models';

/** Отчёт агента: итог, находки, метрики (с baseline), артефакты. */
@Component({
  selector: 'app-report-view',
  imports: [DecimalPipe],
  template: `
    <p class="summary">{{ report().summary }}</p>

    <ul class="findings">
      @for (f of report().findings; track f) {
        <li>{{ f }}</li>
      }
    </ul>

    @if (report().metrics.length) {
      <table class="metrics">
        <thead>
          <tr><th>Метрика</th><th>Baseline</th><th>Результат</th><th>Δ</th></tr>
        </thead>
        <tbody>
          @for (m of report().metrics; track m.name) {
            <tr>
              <td>{{ m.name }}</td>
              <td>{{ m.baseline != null ? (m.baseline | number: '1.0-3') : '—' }}</td>
              <td class="val">{{ m.value | number: '1.0-3' }}{{ m.unit ? ' ' + m.unit : '' }}</td>
              <td [class.good]="isBetter(m)" [class.bad]="isWorse(m)">{{ delta(m) }}</td>
            </tr>
          }
        </tbody>
      </table>
    }

    <div class="artifacts">
      @for (a of report().artifacts; track a.name) {
        <span class="chip chip--outline">{{ a.name }}</span>
      }
    </div>
  `,
  styles: `
    .summary {
      color: var(--color-text-strong);
      font-size: var(--fs-base);
      line-height: var(--lh-relaxed);
    }
    .findings {
      margin: var(--sp-3) 0 0;
      padding-left: var(--sp-5);
      line-height: var(--lh-relaxed);
    }
    .metrics {
      width: 100%;
      margin-top: var(--sp-4);
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    th {
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
      font-weight: var(--fw-medium);
      letter-spacing: var(--ls-caps);
      text-align: left;
      text-transform: uppercase;
    }
    th,
    td {
      padding: var(--sp-2) var(--sp-2) var(--sp-2) 0;
      border-bottom: 1px solid var(--color-border);
    }
    .val {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
    }
    .good {
      color: var(--c-success);
    }
    .bad {
      color: var(--c-danger);
    }
    .artifacts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      margin-top: var(--sp-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportViewComponent {
  readonly report = input.required<Report>();

  protected diff(m: ReportMetric): number | null {
    return m.baseline == null ? null : m.value - m.baseline;
  }

  protected isBetter(m: ReportMetric): boolean {
    const d = this.diff(m);
    return d != null && (m.better === 'higher' ? d > 0 : d < 0);
  }

  protected isWorse(m: ReportMetric): boolean {
    const d = this.diff(m);
    return d != null && (m.better === 'higher' ? d < 0 : d > 0);
  }

  protected delta(m: ReportMetric): string {
    const d = this.diff(m);
    if (d == null) return '';
    const s = Math.abs(d) < 1 ? d.toFixed(3) : d.toFixed(1);
    return d > 0 ? `+${s}` : s;
  }
}
