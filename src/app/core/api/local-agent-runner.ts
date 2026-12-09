import { inject, Injectable } from '@angular/core';
import { AgentStep, Task, TaskEvent } from '../models';
import { SessionService } from '../services/session.service';
import {
  buildCommit,
  buildPlan,
  buildReport,
  buildSteps,
  buildTests,
  guessDataset,
  routeAgent,
  STEP_DURATION_MS,
} from '../data/playbooks';
import { uid } from '../utils/id';

const GAP_MS = 350;
const TEST_TICK_MS = 420;

/**
 * Имитация работы агентов таймерами.
 * Шаги: route → read_task → read_kb → plan → code → test → commit → report → ready.
 * На бэкенде это заменяется событиями от настоящего агента (SSE/WebSocket).
 */
@Injectable({ providedIn: 'root' })
export class LocalAgentRunner {
  private readonly session = inject(SessionService);
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** Новый запуск (задача «Новая» или «На доработке»). */
  start(taskId: string): void {
    this.stop(taskId);
    this.session.updateTask(taskId, (t) => {
      const attempt = t.status === 'rework' ? t.attempt + 1 : t.attempt;
      const agent = t.requestedAgent ?? t.agent ?? routeAgent(t.title);
      const dataset = t.dataset || guessDataset(t.title, agent);
      const event: TaskEvent = {
        id: uid('e_'), type: 'started', text: attempt > 1 ? `Попытка ${attempt}: агент перезапущен` : 'Взял задачу в работу',
        actor: 'orchestrator', actorKind: 'agent', at: new Date().toISOString(),
      };
      return {
        ...t,
        status: 'in_progress',
        attempt,
        dataset,
        plan: [],
        steps: buildSteps(agent, dataset, attempt, t.id),
        tests: [],
        commit: null,
        report: null,
        agentDurationMin: null,
        events: [...t.events, event],
      };
    });
    this.schedule(taskId, 400);
  }

  /** Продолжить после перезагрузки страницы. */
  resume(taskId: string): void {
    if (!this.timers.has(taskId)) this.schedule(taskId, 600);
  }

  stop(taskId: string): void {
    const t = this.timers.get(taskId);
    if (t) clearTimeout(t);
    this.timers.delete(taskId);
  }

  stopAll(): void {
    for (const id of [...this.timers.keys()]) this.stop(id);
  }

  private schedule(taskId: string, ms: number): void {
    this.timers.set(taskId, setTimeout(() => this.tick(taskId), ms));
  }

  private current(taskId: string): Task | undefined {
    return this.session.tasks().find((t) => t.id === taskId);
  }

  private tick(taskId: string): void {
    this.timers.delete(taskId);
    const task = this.current(taskId);
    if (!task || task.status !== 'in_progress') return;
    const idx = task.steps.findIndex((s) => s.state !== 'done');
    if (idx === -1) return;
    const step = task.steps[idx];

    if (step.state === 'pending') {
      this.patchStep(taskId, idx, { state: 'running', startedAt: new Date().toISOString() });
      if (step.kind === 'test') {
        this.schedule(taskId, TEST_TICK_MS);
      } else {
        this.schedule(taskId, STEP_DURATION_MS[step.kind]);
      }
      return;
    }

    // running
    if (step.kind === 'test') {
      const agent = task.agent ?? routeAgent(task.title);
      const all = buildTests(agent, task.dataset, task.id);
      if (task.tests.length < all.length) {
        this.session.updateTask(taskId, (t) => ({ ...t, tests: all.slice(0, t.tests.length + 1) }));
        this.schedule(taskId, TEST_TICK_MS);
        return;
      }
    }
    this.complete(task, idx);
    this.schedule(taskId, GAP_MS);
  }

  private complete(task: Task, idx: number): void {
    const step = task.steps[idx];
    const now = new Date().toISOString();
    const agent = task.requestedAgent ?? task.agent ?? routeAgent(task.title);

    this.session.updateTask(task.id, (t) => {
      const steps = t.steps.map((s, i) => (i === idx ? { ...s, state: 'done' as const, finishedAt: now } : s));
      const next: Task = { ...t, steps };
      switch (step.kind) {
        case 'route':
          next.agent = agent;
          next.events = [...t.events, ev('routed', `Назначил агента`, 'orchestrator', now)];
          break;
        case 'read_task': {
          const lastRework = [...t.comments].reverse().find((c) => c.kind === 'rework');
          if (t.attempt > 1 && lastRework) {
            next.steps = steps.map((s, i) => (i === idx ? { ...s, detail: `Учитываю комментарий: «${lastRework.text}»` } : s));
          }
          break;
        }
        case 'plan':
          next.plan = buildPlan(agent, t.dataset, t.id);
          break;
        case 'commit':
          next.commit = buildCommit(t.id, agent, t.title, t.dataset, t.attempt);
          next.steps = steps.map((s, i) =>
            i === idx ? { ...s, detail: `Коммит ${next.commit!.sha} в ветку ${next.commit!.branch}` } : s,
          );
          break;
        case 'report':
          next.report = buildReport(agent, t.dataset, t.id);
          break;
        case 'ready': {
          const started = t.steps[0]?.startedAt ?? t.created.at;
          next.status = 'review';
          next.agentDurationMin = Math.max(1, Math.round((Date.parse(now) - Date.parse(started)) / 60_000));
          next.events = [...t.events, ev('review', 'Готово к проверке', agent, now)];
          break;
        }
      }
      return next;
    });
  }

  private patchStep(taskId: string, idx: number, patch: Partial<AgentStep>): void {
    this.session.updateTask(taskId, (t) => ({
      ...t,
      steps: t.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  }
}

function ev(type: TaskEvent['type'], text: string, actor: string, at: string): TaskEvent {
  return { id: uid('e_'), type, text, actor, actorKind: 'agent', at };
}
