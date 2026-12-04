import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AgentApi, TaskApi } from '../../core/api';
import { AGENT_TYPES, AgentType } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { formatMinutes, formatPercent } from '../../core/utils/format';
import { DonutChartComponent, DonutSlice } from '../../shared/charts/donut-chart.component';
import { LineChartComponent } from '../../shared/charts/line-chart.component';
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
    LineChartComponent,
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
  protected readonly recent = computed(() =>
    [...this.tasks()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
  );

  protected readonly slices = computed<DonutSlice[]>(() => {
    const m = this.m();
    return m ? this.agents.map((a) => ({ label: a.name, value: m.perAgent[a.id].total, colorVar: a.colorVar })) : [];
  });

  protected readonly successTone = computed(() => {
    const m = this.m();
    return !m ? 'neutral' : m.successRate >= m.successTarget ? 'good' : 'bad';
  });
}
