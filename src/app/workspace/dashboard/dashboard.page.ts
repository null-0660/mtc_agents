import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AgentApi, TaskApi } from '../../core/api';
import { AGENT_TYPES, AgentType } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { formatMinutes, formatPercent } from '../../core/utils/format';
import { recentWork } from '../../core/utils/task-agent';
import { AuthService } from '../../core/services/auth.service';
import { DonutChartComponent, DonutSlice } from '../../shared/charts/donut-chart.component';
import { ActivityHeatmapComponent } from '../../shared/charts/activity-heatmap.component';
import { dayKey } from '../../shared/charts/activity-heatmap';
import { MeterComponent } from '../../shared/charts/meter.component';
import { KpiCardComponent } from '../../shared/kpi-card.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { HumanVsAgentComponent } from './human-vs-agent.component';
import { CurrentTaskComponent } from './current-task.component';

const CHART_VAR: Record<AgentType, string> = {
  analyst: '--chart-1',
  data_engineer: '--chart-2',
  ml_engineer: '--chart-3',
};

/** Dashboard. Все цифры — из AgentApi.metrics() / TaskApi.list(). */
@Component({
  selector: 'app-dashboard-page',
  imports: [
    RouterLink,
    KpiCardComponent,
    ActivityHeatmapComponent,
    DonutChartComponent,
    MeterComponent,
    StatusBadgeComponent,
    HumanVsAgentComponent,
    CurrentTaskComponent,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  protected readonly m = toSignal(inject(AgentApi).metrics());
  private readonly tasks = toSignal(inject(TaskApi).list(), { initialValue: [] });

  protected readonly agents = AGENT_TYPES.map((id) => ({ id, name: AGENT_PROFILES[id].name, colorVar: CHART_VAR[id] }));
  protected readonly pct = formatPercent;
  protected readonly mins = formatMinutes;

  protected readonly current = computed(() => this.tasks().find((t) => t.status === 'in_progress') ?? null);
  private readonly me = inject(AuthService).author;
  /** Последние задачи — как «Недавние чаты»: только то, с чем работал пользователь. */
  protected readonly recent = computed(() => recentWork(this.tasks(), this.me()?.id, 4));

  /** Выполненные (принятые) задачи по дням: день последнего события «Принято». */
  protected readonly doneByDay = computed(() => {
    const counts = new Map<string, number>();
    for (const t of this.tasks()) {
      if (t.status !== 'accepted') continue;
      const accepted = t.events.filter((e) => e.type === 'accepted').at(-1)?.at ?? t.updatedAt;
      const key = dayKey(new Date(accepted));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  });

  /** Начало работы с TRINITY — самая ранняя задача. */
  protected readonly since = computed(() => {
    const first = this.tasks().reduce<string | null>((min, t) => (!min || t.created.at < min ? t.created.at : min), null);
    return first ? new Date(first) : null;
  });

  protected readonly slices = computed<DonutSlice[]>(() => {
    const m = this.m();
    return m ? this.agents.map((a) => ({ label: a.name, value: m.perAgent[a.id].total, colorVar: a.colorVar })) : [];
  });

  protected readonly successTone = computed(() => {
    const m = this.m();
    return !m ? 'neutral' : m.successRate >= m.successTarget ? 'good' : 'bad';
  });
}
