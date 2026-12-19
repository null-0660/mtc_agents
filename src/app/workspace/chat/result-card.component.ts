import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ReportMetric, Task } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

export type Verdict = 'ok' | 'limited' | 'bad' | 'failed';

const VERDICT_LABEL: Record<Verdict, string> = {
  ok: 'Годно',
  limited: 'Пригодно с ограничениями',
  bad: 'Не годно',
  failed: 'Не выполнено',
};

/** Вердикт по тому, что пришло от агента: успех запуска и тесты. */
export function verdictOf(t: Task): Verdict {
  if (t.run?.success === false || (!t.report && t.tests.length === 0)) return 'failed';
  const passed = t.tests.filter((x) => x.passed).length;
  if (t.tests.length && passed === t.tests.length) return 'ok';
  if (passed > 0 || (t.report && !t.tests.length)) return 'limited';
  return 'bad';
}

/** Итоги работы агента в чате: вердикт, сводка, находки, проверки, артефакты, «Принять» / «Вернуть». Сворачивается. */
@Component({
  selector: 'app-result-card',
  imports: [RouterLink, StampPipe, AgentNamePipe],
  templateUrl: './result-card.component.html',
  styleUrl: './result-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultCardComponent {
  readonly task = input.required<Task>();
  readonly accept = output<string>();
  readonly rework = output<string>();

  protected readonly open = signal(true);
  protected readonly reason = signal('');
  protected readonly verdict = computed(() => verdictOf(this.task()));
  protected readonly verdictLabel = computed(() => VERDICT_LABEL[this.verdict()]);
  protected readonly passed = computed(() => this.task().tests.filter((t) => t.passed).length);
  protected readonly finishedAt = computed(() => this.task().steps.at(-1)?.finishedAt ?? this.task().updatedAt);
  /** Почему не получилось — последний шаг с ошибкой. */
  protected readonly problem = computed(() => {
    const s = [...this.task().steps].reverse().find((x) => x.state === 'error');
    return s ? s.detail || s.title : '';
  });

  protected delta(m: ReportMetric): string {
    if (m.baseline === undefined || m.baseline === null) return '';
    const d = m.value - m.baseline;
    const good = m.better === 'higher' ? d >= 0 : d <= 0;
    return `${d >= 0 ? '+' : ''}${round(d)}${m.unit ?? ''} ${good ? '↑' : '↓'}`;
  }

  protected value(m: ReportMetric): string {
    return `${round(m.value)}${m.unit ?? ''}`;
  }

  protected sendRework(): void {
    const text = this.reason().trim();
    if (!text) return;
    this.rework.emit(text);
    this.reason.set('');
  }
}

function round(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(Math.abs(n) < 1 ? 3 : 2);
}
