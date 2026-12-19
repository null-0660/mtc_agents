import { Author, Report, Task, TaskComment, TaskEvent, TaskStatus } from '../models';
import { CONTROL_TASKS, controlDescription } from './control-tasks';
import { buildCommit, buildPlan, buildReport, buildSteps, buildTests } from './playbooks';

/**
 * Стартовые задачи: 15 контрольных задач команды (по 5 на агента, см. control-tasks.ts).
 * Статусы и время — демо-сценарий локального режима; задаются относительно «сейчас»,
 * чтобы графики за 7 дней были живыми.
 */

export const SEED_LEAD: Author = { id: 'seed-lead', name: 'Мария Соколова', initials: 'МС' };
export const SEED_ANALYST: Author = { id: 'seed-analyst', name: 'Иван Петров', initials: 'ИП' };

/** Как контрольная задача выглядит на старте демо: статус и время. Тексты — из CONTROL_TASKS. */
interface SeedSpec {
  id: string;
  status: TaskStatus;
  daysAgo: number;
  hour: number;
  agentMin: number;
  humanMin: number;
  author: Author;
  /** Сколько шагов выполнено для in_progress (остальное досимулирует раннер). */
  stepsDone?: number;
  attempt?: number;
  /** Замечание при возврате на доработку — по критериям приёмки задачи. */
  reworkComment?: string;
}

const SPECS: SeedSpec[] = [
  // ---------- Analyst (quality, Issues #1–#5) ----------
  { id: 'TRI-001', status: 'accepted', daysAgo: 6, hour: 10, agentMin: 9, humanMin: 18, author: SEED_LEAD },
  { id: 'TRI-002', status: 'accepted', daysAgo: 5, hour: 12, agentMin: 7, humanMin: 20, author: SEED_ANALYST },
  { id: 'TRI-003', status: 'accepted', daysAgo: 4, hour: 15, agentMin: 6, humanMin: 25, author: SEED_LEAD },
  { id: 'TRI-004', status: 'review', daysAgo: 1, hour: 11, agentMin: 11, humanMin: 25, author: SEED_ANALYST },
  { id: 'TRI-005', status: 'in_progress', daysAgo: 0, hour: 9, agentMin: 0, humanMin: 30, author: SEED_LEAD, stepsDone: 4 },

  // ---------- Data Engineer (de, Issues #6–#10) ----------
  { id: 'TRI-006', status: 'accepted', daysAgo: 6, hour: 14, agentMin: 18, humanMin: 25, author: SEED_LEAD },
  {
    id: 'TRI-007', status: 'accepted', daysAgo: 5, hour: 16, agentMin: 22, humanMin: 32, author: SEED_ANALYST, attempt: 2,
    reworkComment: 'ctr при нуле показов должен быть 0.0 — как в 05_data_marts.md.',
  },
  { id: 'TRI-008', status: 'accepted', daysAgo: 3, hour: 10, agentMin: 15, humanMin: 35, author: SEED_LEAD },
  {
    id: 'TRI-009', status: 'rework', daysAgo: 1, hour: 15, agentMin: 19, humanMin: 35, author: SEED_ANALYST,
    reworkComment: 'В отчёте нет числа отбракованных сообщений — по задаче нужны и успешно обработанные, и отбракованные.',
  },
  { id: 'TRI-010', status: 'new', daysAgo: 0, hour: 10, agentMin: 0, humanMin: 25, author: SEED_LEAD },

  // ---------- ML Engineer (ml, ML-01…ML-05 = Issues #11–#15) ----------
  { id: 'TRI-011', status: 'accepted', daysAgo: 6, hour: 16, agentMin: 24, humanMin: 40, author: SEED_LEAD },
  { id: 'TRI-012', status: 'accepted', daysAgo: 4, hour: 11, agentMin: 14, humanMin: 45, author: SEED_ANALYST },
  { id: 'TRI-013', status: 'accepted', daysAgo: 3, hour: 14, agentMin: 17, humanMin: 40, author: SEED_LEAD },
  { id: 'TRI-014', status: 'review', daysAgo: 1, hour: 13, agentMin: 21, humanMin: 45, author: SEED_ANALYST },
  { id: 'TRI-015', status: 'in_progress', daysAgo: 0, hour: 10, agentMin: 0, humanMin: 40, author: SEED_LEAD, stepsDone: 3 },
];

function at(daysAgo: number, hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  // Задачи «сегодня» не должны оказаться в будущем.
  const now = Date.now();
  if (d.getTime() > now) d.setTime(now - (daysAgo + 1) * 7 * 60_000);
  return d;
}

const iso = (d: Date) => d.toISOString();
const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);

function seedTask(s: SeedSpec, index: number): Task {
  const c = CONTROL_TASKS.find((t) => t.id === s.id)!;
  const created = at(s.daysAgo, s.hour, (index * 7) % 50);
  const attempt = s.attempt ?? (s.status === 'rework' ? 1 : 1);
  const done = s.status === 'review' || s.status === 'accepted' || s.status === 'rework';
  const stepsDone = done ? Infinity : (s.stepsDone ?? 0);
  const started = plus(created, 1);
  const finished = plus(started, s.agentMin);

  const steps = buildSteps(c.agent, c.dataset, attempt, s.id).map((step, i) => {
    if (i >= stepsDone) return step;
    const span = s.agentMin || 6;
    return {
      ...step,
      state: 'done' as const,
      startedAt: iso(plus(started, (span * i) / 9)),
      finishedAt: iso(plus(started, (span * (i + 1)) / 9)),
    };
  });

  const report: Report | null = done ? buildReport(c.agent, c.dataset, s.id) : null;

  const events: TaskEvent[] = [
    { id: `${s.id}-e1`, type: 'created', text: 'Создал задачу', actor: s.author.name, actorKind: 'human', at: iso(created) },
  ];
  if (s.status !== 'new') {
    events.push({ id: `${s.id}-e2`, type: 'routed', text: `Назначил агента`, actor: 'orchestrator', actorKind: 'agent', at: iso(started) });
  }
  const comments: TaskComment[] = [];
  if (s.reworkComment) {
    const reworkAt = plus(finished, 30);
    events.push(
      { id: `${s.id}-e3`, type: 'review', text: 'Готово к проверке', actor: c.agent, actorKind: 'agent', at: iso(finished) },
      { id: `${s.id}-e4`, type: 'rework', text: 'Вернул на доработку', actor: SEED_LEAD.name, actorKind: 'human', at: iso(reworkAt) },
    );
    comments.push({ id: `${s.id}-c1`, kind: 'rework', text: s.reworkComment, created: { by: SEED_LEAD, at: iso(reworkAt) } });
  }
  if (s.status === 'review' || s.status === 'accepted') {
    const reviewAt = s.attempt === 2 ? plus(finished, 60 + s.agentMin) : finished;
    events.push({ id: `${s.id}-e5`, type: 'review', text: 'Готово к проверке', actor: c.agent, actorKind: 'agent', at: iso(reviewAt) });
    if (s.status === 'accepted') {
      const acceptAt = plus(reviewAt, 25);
      events.push({ id: `${s.id}-e6`, type: 'accepted', text: 'Принял результат', actor: SEED_LEAD.name, actorKind: 'human', at: iso(acceptAt) });
      comments.push({ id: `${s.id}-c2`, kind: 'accept', text: 'Проверила, всё сходится. Принято.', created: { by: SEED_LEAD, at: iso(acceptAt) } });
    }
  }

  const lastAt = events[events.length - 1].at;
  return {
    id: s.id,
    title: c.title,
    description: controlDescription(c),
    agent: s.status === 'new' ? null : c.agent,
    requestedAgent: null,
    status: s.status,
    dataset: c.dataset,
    created: { by: s.author, at: iso(created) },
    updatedAt: lastAt,
    attempt,
    plan: s.status === 'new' ? [] : buildPlan(c.agent, c.dataset, s.id),
    steps: s.status === 'new' ? [] : steps,
    tests: done ? buildTests(c.agent, c.dataset, s.id) : [],
    commit: done ? buildCommit(s.id, c.agent, c.title, c.dataset, attempt) : null,
    report,
    comments,
    events,
    agentDurationMin: done ? s.agentMin : null,
    humanEstimateMin: s.humanMin,
  };
}

/** 15 контрольных задач команды — новые, ещё не запускались (загружаются по кнопке на доске). */
export function createControlTasks(author: Author): Task[] {
  const label = { analyst: 'quality', data_engineer: 'de', ml_engineer: 'ml' } as const;
  return SPECS.map((s, i) => {
    const t = seedTask({ ...s, status: 'new', attempt: 1, reworkComment: undefined, daysAgo: 0, author }, i);
    return { ...t, label: label[CONTROL_TASKS[i].agent] };
  });
}

/** Подсказки в пустом чате — примеры задач. */
export const TASK_SUGGESTIONS: { label: string; title: string }[] = [
  { label: 'Качество показов', title: 'Проверь качество таблицы impressions' },
  { label: 'Витрина рекламы', title: 'Собери витрину mart_ad_performance' },
  { label: 'Модель кликов', title: 'Улучши модель предсказания кликов' },
];
