import { inject, Injectable } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { map, Observable } from 'rxjs';
import { AGENT_IDS, AGENT_TYPES, AgentStatus, AgentType, DashboardMetrics, DayPoint, Task } from '../models';
import { SessionService } from '../services/session.service';
import { AGENT_PROFILES } from '../data/agents.data';
import { routeAgent } from '../data/playbooks';
import { AgentApi } from './agent.api';

export const SUCCESS_TARGET = 0.8;
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

/** Метрики считаются из задач сессии — на бэкенде их отдаст /api/metrics. */
@Injectable()
export class LocalAgentApi extends AgentApi {
  private readonly tasks$ = toObservable(inject(SessionService).tasks);

  statuses(): Observable<AgentStatus[]> {
    return this.tasks$.pipe(map(computeStatuses));
  }

  metrics(): Observable<DashboardMetrics> {
    return this.tasks$.pipe(map(computeMetrics));
  }
}

/** Решённые человеком задачи и успешные (приняты без возврата). */
function decided(tasks: Task[]) {
  const done = tasks.filter((t) => t.status === 'accepted' || t.comments.some((c) => c.kind === 'rework'));
  const ok = done.filter((t) => t.status === 'accepted' && !t.comments.some((c) => c.kind === 'rework'));
  return { done: done.length, ok: ok.length };
}

const rate = (d: { done: number; ok: number }) => (d.done ? d.ok / d.done : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const isBusy = (t: Task) => t.status === 'in_progress';

function computeStatuses(tasks: Task[]): AgentStatus[] {
  return AGENT_IDS.map((id) => {
    const own = id === 'orchestrator' ? tasks.filter((t) => t.agent) : tasks.filter((t) => t.agent === id);
    const working =
      id === 'orchestrator'
        ? tasks.find((t) => isBusy(t) && t.steps.find((s) => s.state !== 'done')?.agent === 'orchestrator')
        : own.find(isBusy);
    return {
      ...AGENT_PROFILES[id],
      state: working ? 'working' : 'idle',
      currentTaskId: working?.id ?? null,
      tasksTotal: own.length,
      tasksAccepted: own.filter((t) => t.status === 'accepted').length,
      successRate: rate(decided(own)),
      avgDurationMin: Math.round(avg(own.map((t) => t.agentDurationMin ?? 0).filter(Boolean))),
    };
  });
}

function computeMetrics(tasks: Task[]): DashboardMetrics {
  const finished = tasks.filter((t) => t.agentDurationMin);
  const perAgent = Object.fromEntries(
    AGENT_TYPES.map((a) => {
      // Ещё не назначенные задачи относим к агенту, которого выберет Orchestrator.
      const own = tasks.filter((t) => (t.agent ?? t.requestedAgent ?? routeAgent(t.title)) === a);
      return [a, { total: own.length, successRate: rate(decided(own)), load: tasks.length ? own.length / tasks.length : 0 }];
    }),
  ) as Record<AgentType, { total: number; successRate: number; load: number }>;

  const testsTotal = tasks.reduce((n, t) => n + t.tests.length, 0);
  const testsPassed = tasks.reduce((n, t) => n + t.tests.filter((x) => x.passed).length, 0);

  return {
    total: tasks.length,
    accepted: tasks.filter((t) => t.status === 'accepted').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    onReview: tasks.filter((t) => t.status === 'review').length,
    successRate: rate(decided(tasks)),
    successTarget: SUCCESS_TARGET,
    agentsOnline: 4,
    agentsTotal: 4,
    avgAgentMin: Math.round(avg(finished.map((t) => t.agentDurationMin!))),
    avgHumanMin: Math.round(avg(finished.map((t) => t.humanEstimateMin))),
    testsPassed,
    testsTotal,
    perAgent,
    daily: lastSevenDays(tasks),
  };
}

function lastSevenDays(tasks: Task[]): DayPoint[] {
  const days: DayPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toDateString();
    days.push({
      label: i === 0 ? 'Сегодня' : WEEKDAYS[d.getDay()],
      value: tasks.filter((t) => new Date(t.created.at).toDateString() === key).length,
    });
  }
  return days;
}
