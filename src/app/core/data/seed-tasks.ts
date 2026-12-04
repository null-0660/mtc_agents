import { AgentType, Author, Report, Task, TaskComment, TaskEvent, TaskStatus } from '../models';
import { buildCommit, buildPlan, buildReport, buildSteps, buildTests } from './playbooks';

/**
 * Стартовые задачи: 15 штук, по 5 на агента.
 * Время задаётся относительно «сейчас», чтобы графики за 7 дней были живыми.
 */

export const SEED_LEAD: Author = { id: 'seed-lead', name: 'Мария Соколова', initials: 'МС' };
export const SEED_ANALYST: Author = { id: 'seed-analyst', name: 'Иван Петров', initials: 'ИП' };

interface SeedSpec {
  id: string;
  agent: AgentType;
  title: string;
  description: string;
  dataset: string;
  status: TaskStatus;
  daysAgo: number;
  hour: number;
  agentMin: number;
  humanMin: number;
  author: Author;
  /** Сколько шагов выполнено для in_progress (остальное досимулирует раннер). */
  stepsDone?: number;
  attempt?: number;
  reworkComment?: string;
  report?: Partial<Report>;
}

const SPECS: SeedSpec[] = [
  // ---------- Analyst ----------
  {
    id: 'TRI-001', agent: 'analyst', title: 'Проверь качество таблицы кликов',
    description: 'Нужен отчёт по таблице clicks: пропуски, дубли, аномалии за последние 30 дней. Что критично для обучения модели CTR?',
    dataset: 'clicks', status: 'accepted', daysAgo: 6, hour: 10, agentMin: 9, humanMin: 150, author: SEED_LEAD,
    report: {
      summary: 'В clicks 0,3% дублей по event_id и ботовый всплеск 14-го числа. После очистки таблица пригодна для обучения.',
      findings: [
        'Дубли: 3 812 строк с одинаковым event_id — удалить',
        'Пропуски: 2,1% в user_agent — некритично',
        'Аномалия: ×4 кликов с 12 IP в 03:00–04:00 — бот-трафик',
      ],
    },
  },
  {
    id: 'TRI-002', agent: 'analyst', title: 'Найди дубли в таблице показов',
    description: 'В impressions подозрение на двойную запись событий из RTB. Посчитать долю дублей и найти причину.',
    dataset: 'impressions', status: 'accepted', daysAgo: 5, hour: 12, agentMin: 7, humanMin: 120, author: SEED_ANALYST,
    report: {
      summary: 'Дубли 1,8% — все из одного дата-центра, задвоение при ретраях. Нужна дедупликация по (request_id, slot_id).',
      findings: ['1,8% строк — дубли по (request_id, slot_id)', '100% дублей из dc-2, окно ретрая 2 с', 'Предложена дедупликация в загрузке'],
    },
  },
  {
    id: 'TRI-003', agent: 'analyst', title: 'Проверь пропуски в профилях пользователей',
    description: 'Таблица users: какие поля заполнены плохо и можно ли их использовать как признаки.',
    dataset: 'users', status: 'accepted', daysAgo: 4, hour: 15, agentMin: 6, humanMin: 90, author: SEED_LEAD,
    report: {
      summary: 'age и gender заполнены на 61% и 58% — как признаки только с флагом пропуска. geo заполнено на 99%.',
      findings: ['age: 39% пропусков', 'gender: 42% пропусков', 'geo, device_type: < 1% пропусков'],
    },
  },
  {
    id: 'TRI-004', agent: 'analyst', title: 'Найди аномалии в RTB-запросах за неделю',
    description: 'rtb_requests за последние 7 дней: всплески, провалы, невалидные ставки.',
    dataset: 'rtb_requests', status: 'review', daysAgo: 1, hour: 11, agentMin: 11, humanMin: 180, author: SEED_ANALYST,
    report: {
      summary: 'Две аномалии: провал запросов на 40% во вторник 18:00 и 0,2% ставок с bid_floor > bid.',
      findings: ['Провал −40% во вторник 18:00–18:20 (совпадает с деплоем)', '0,2% запросов с bid_floor > bid', 'Распределение ставок без сдвигов'],
    },
  },
  {
    id: 'TRI-005', agent: 'analyst', title: 'Сверь клики и показы по кампаниям',
    description: 'Для каждой кампании CTR должен быть ≤ 1. Найти кампании, где кликов больше, чем показов.',
    dataset: 'clicks', status: 'in_progress', daysAgo: 0, hour: 9, agentMin: 0, humanMin: 100, author: SEED_LEAD, stepsDone: 4,
  },

  // ---------- Data Engineer ----------
  {
    id: 'TRI-006', agent: 'data_engineer', title: 'Подключи витрину покупок',
    description: 'Новая витрина purchases_mart от команды e-com. Подключить к хранилищу, чтобы покупки можно было джойнить с кликами.',
    dataset: 'purchases_mart', status: 'accepted', daysAgo: 6, hour: 14, agentMin: 18, humanMin: 300, author: SEED_LEAD,
    report: {
      summary: 'purchases_mart подключена: 412 908 строк, загрузка раз в час, ключ (user_id, order_id).',
      findings: ['Партиции по event_date, хранение 180 дней', 'Связь с clicks по user_id + окно 7 дней', 'Статья «Витрина покупок» добавлена в базу знаний'],
    },
  },
  {
    id: 'TRI-007', agent: 'data_engineer', title: 'Подключи таблицу конверсий из S3',
    description: 'Партнёр выкладывает конверсии в S3 (parquet). Нужна ежедневная загрузка.',
    dataset: 'conversions', status: 'accepted', daysAgo: 5, hour: 16, agentMin: 22, humanMin: 360, author: SEED_ANALYST, attempt: 2,
    reworkComment: 'Загрузка не идемпотентна: при повторном запуске строки дублируются. Нужен MERGE по conversion_id.',
  },
  {
    id: 'TRI-008', agent: 'data_engineer', title: 'Собери витрину активности пользователей по дням',
    description: 'user_daily_activity: показы, клики, покупки на пользователя за день — для признаков модели.',
    dataset: 'user_daily_activity', status: 'accepted', daysAgo: 3, hour: 10, agentMin: 15, humanMin: 240, author: SEED_LEAD,
  },
  {
    id: 'TRI-009', agent: 'data_engineer', title: 'Добавь инкрементальную загрузку RTB-запросов',
    description: 'Сейчас rtb_requests перезаливается целиком. Перевести на инкремент по event_time.',
    dataset: 'rtb_requests', status: 'rework', daysAgo: 1, hour: 15, agentMin: 19, humanMin: 280, author: SEED_ANALYST,
    reworkComment: 'Опоздавшие события (до 2 часов) теряются. Добавь перекрытие окна загрузки.',
  },
  {
    id: 'TRI-010', agent: 'data_engineer', title: 'Подключи справочник рекламных кампаний',
    description: 'campaigns из CRM: название, рекламодатель, бюджет. Обновление раз в сутки.',
    dataset: 'campaigns', status: 'new', daysAgo: 0, hour: 10, agentMin: 0, humanMin: 180, author: SEED_LEAD,
  },

  // ---------- ML Engineer ----------
  {
    id: 'TRI-011', agent: 'ml_engineer', title: 'Улучши модель предсказания кликов',
    description: 'Модель CTR (логрегрессия) — baseline ROC-AUC 0.742. Попробовать новые признаки и бустинг.',
    dataset: 'clicks', status: 'accepted', daysAgo: 6, hour: 16, agentMin: 24, humanMin: 480, author: SEED_LEAD,
    report: {
      summary: 'LightGBM + 6 новых признаков: ROC-AUC 0.764 против 0.742 у baseline.',
      metrics: [
        { name: 'ROC-AUC', value: 0.764, baseline: 0.742, better: 'higher' },
        { name: 'Logloss', value: 0.428, baseline: 0.447, better: 'lower' },
      ],
    },
  },
  {
    id: 'TRI-012', agent: 'ml_engineer', title: 'Добавь признаки времени суток в модель CTR',
    description: 'Час и день недели показа, циклическое кодирование.',
    dataset: 'impressions', status: 'accepted', daysAgo: 4, hour: 11, agentMin: 14, humanMin: 240, author: SEED_ANALYST,
    report: {
      summary: 'Признаки времени дали +0.006 ROC-AUC, вклад в основном вечером.',
      metrics: [
        { name: 'ROC-AUC', value: 0.770, baseline: 0.764, better: 'higher' },
        { name: 'Logloss', value: 0.424, baseline: 0.428, better: 'lower' },
      ],
    },
  },
  {
    id: 'TRI-013', agent: 'ml_engineer', title: 'Сравни LightGBM и логрегрессию на кликах',
    description: 'Честное сравнение на одинаковых сплитах, с доверительными интервалами.',
    dataset: 'clicks', status: 'accepted', daysAgo: 3, hour: 14, agentMin: 17, humanMin: 300, author: SEED_LEAD,
    report: {
      summary: 'LightGBM стабильно лучше: +0.024 ROC-AUC, интервалы не пересекаются.',
      metrics: [
        { name: 'ROC-AUC', value: 0.770, baseline: 0.746, better: 'higher' },
        { name: 'Время обучения', value: 6.2, baseline: 1.1, unit: 'мин', better: 'lower' },
      ],
    },
  },
  {
    id: 'TRI-014', agent: 'ml_engineer', title: 'Добавь признаки частоты показов пользователю',
    description: 'Сколько раз пользователь видел объявление/кампанию за 1, 7 и 30 дней.',
    dataset: 'impressions', status: 'review', daysAgo: 1, hour: 13, agentMin: 21, humanMin: 360, author: SEED_ANALYST,
  },
  {
    id: 'TRI-015', agent: 'ml_engineer', title: 'Откалибруй вероятности модели CTR',
    description: 'Предсказанный CTR завышен на 12%. Нужна калибровка (isotonic/Platt) без потери ROC-AUC.',
    dataset: 'clicks', status: 'in_progress', daysAgo: 0, hour: 10, agentMin: 0, humanMin: 200, author: SEED_LEAD, stepsDone: 3,
  },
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
  const created = at(s.daysAgo, s.hour, (index * 7) % 50);
  const attempt = s.attempt ?? (s.status === 'rework' ? 1 : 1);
  const done = s.status === 'review' || s.status === 'accepted' || s.status === 'rework';
  const stepsDone = done ? Infinity : (s.stepsDone ?? 0);
  const started = plus(created, 1);
  const finished = plus(started, s.agentMin);

  const steps = buildSteps(s.agent, s.dataset, attempt).map((step, i) => {
    if (i >= stepsDone) return step;
    const span = s.agentMin || 6;
    return {
      ...step,
      state: 'done' as const,
      startedAt: iso(plus(started, (span * i) / 9)),
      finishedAt: iso(plus(started, (span * (i + 1)) / 9)),
    };
  });

  const base = buildReport(s.agent, s.dataset);
  const report: Report | null = done ? { ...base, ...s.report } : null;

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
      { id: `${s.id}-e3`, type: 'review', text: 'Готово к проверке', actor: s.agent, actorKind: 'agent', at: iso(finished) },
      { id: `${s.id}-e4`, type: 'rework', text: 'Вернул на доработку', actor: SEED_LEAD.name, actorKind: 'human', at: iso(reworkAt) },
    );
    comments.push({ id: `${s.id}-c1`, kind: 'rework', text: s.reworkComment, created: { by: SEED_LEAD, at: iso(reworkAt) } });
  }
  if (s.status === 'review' || s.status === 'accepted') {
    const reviewAt = s.attempt === 2 ? plus(finished, 60 + s.agentMin) : finished;
    events.push({ id: `${s.id}-e5`, type: 'review', text: 'Готово к проверке', actor: s.agent, actorKind: 'agent', at: iso(reviewAt) });
    if (s.status === 'accepted') {
      const acceptAt = plus(reviewAt, 25);
      events.push({ id: `${s.id}-e6`, type: 'accepted', text: 'Принял результат', actor: SEED_LEAD.name, actorKind: 'human', at: iso(acceptAt) });
      comments.push({ id: `${s.id}-c2`, kind: 'accept', text: 'Проверила, всё сходится. Принято.', created: { by: SEED_LEAD, at: iso(acceptAt) } });
    }
  }

  const lastAt = events[events.length - 1].at;
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    agent: s.status === 'new' ? null : s.agent,
    requestedAgent: null,
    status: s.status,
    dataset: s.dataset,
    created: { by: s.author, at: iso(created) },
    updatedAt: lastAt,
    attempt,
    plan: s.status === 'new' ? [] : buildPlan(s.agent, s.dataset),
    steps: s.status === 'new' ? [] : steps,
    tests: done ? buildTests(s.agent, s.dataset) : [],
    commit: done ? buildCommit(s.id, s.agent, s.title, s.dataset, attempt) : null,
    report,
    comments,
    events,
    agentDurationMin: done ? s.agentMin : null,
    humanEstimateMin: s.humanMin,
  };
}

export function createSeedTasks(): Task[] {
  return SPECS.map(seedTask);
}

/** Подсказки в пустом чате — примеры задач. */
export const TASK_SUGGESTIONS: { label: string; title: string }[] = [
  { label: 'Качество кликов', title: 'Проверь качество таблицы кликов' },
  { label: 'Витрина покупок', title: 'Подключи витрину покупок' },
  { label: 'Модель кликов', title: 'Улучши модель предсказания кликов' },
];
