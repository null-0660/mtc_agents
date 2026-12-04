import { AgentStep, AgentType, Commit, Report, StepKind, TestResult } from '../models';
import { fakeSha } from '../utils/id';

/**
 * «Сценарии» агентов для локального режима: из заголовка задачи собирают
 * правдоподобный план, шаги, тесты, отчёт и коммит.
 * На бэкенде всё это будет приходить от настоящих агентов.
 */

export const DATASETS = ['clicks', 'impressions', 'users', 'rtb_requests', 'purchases_mart'] as const;

export const REPO_URL = 'https://github.com/null-0660/mtc_agents';

const ROUTES: { agent: AgentType; re: RegExp }[] = [
  { agent: 'ml_engineer', re: /модел|признак|ctr|предсказ|обуч|калибр|lightgbm|baseline|roc|auc|logloss/i },
  { agent: 'data_engineer', re: /подключ|витрин|источник|загруз|etl|пайплайн|справочник|s3|kafka|инкремент/i },
  { agent: 'analyst', re: /качеств|дубл|пропуск|аномал|провер|свер|выброс/i },
];

/** Как Orchestrator выбирает агента в локальном режиме — по ключевым словам. */
export function routeAgent(title: string): AgentType {
  return ROUTES.find((r) => r.re.test(title))?.agent ?? 'analyst';
}

export function guessDataset(title: string, agent: AgentType): string {
  const t = title.toLowerCase();
  if (/покуп/.test(t)) return 'purchases_mart';
  if (/rtb/.test(t)) return 'rtb_requests';
  if (/показ/.test(t)) return 'impressions';
  if (/пользоват|профил/.test(t)) return 'users';
  if (/клик|ctr/.test(t)) return 'clicks';
  return agent === 'data_engineer' ? 'new_source' : 'clicks';
}

export function buildPlan(agent: AgentType, dataset: string): string[] {
  switch (agent) {
    case 'analyst':
      return [
        `Загрузить таблицу ${dataset} и описать схему`,
        'Посчитать пропуски по каждой колонке',
        'Найти полные и частичные дубли по ключу события',
        'Проверить аномалии: выбросы, всплески по дням, невалидные значения',
        'Собрать отчёт: что критично, что можно оставить',
      ];
    case 'data_engineer':
      return [
        `Изучить источник ${dataset} и описать контракт данных`,
        'Создать DDL таблицы и партиционирование по дате',
        'Написать загрузку (инкрементально по event_date)',
        'Добавить проверки: схема, количество строк, ключи',
        'Обновить статью в базе знаний',
      ];
    case 'ml_engineer':
      return [
        'Зафиксировать baseline: текущая модель CTR и её ROC-AUC',
        'Собрать новые признаки из clicks + impressions + users',
        'Обучить модель на тех же сплитах',
        'Сравнить с baseline на отложенной выборке',
        'Описать результат и риски',
      ];
  }
}

const CODE_FILE: Record<AgentType, (ds: string) => string> = {
  analyst: (ds) => `checks/${ds}_quality.py`,
  data_engineer: (ds) => `pipelines/${ds}/load.sql`,
  ml_engineer: () => 'models/ctr/features.py',
};

const TESTS: Record<AgentType, (ds: string) => string[]> = {
  analyst: (ds) => [
    `${ds}: схема совпадает с контрактом`,
    'пропуски посчитаны по всем колонкам',
    'дубли по event_id найдены',
    'аномалии по дням размечены',
    'отчёт воспроизводится на срезе',
    'нет обращений к проду на запись',
  ],
  data_engineer: (ds) => [
    `DDL ${ds} применяется без ошибок`,
    'загрузка идемпотентна',
    'число строк совпадает с источником',
    'первичный ключ уникален',
    'партиции по event_date созданы',
    'статья в базе знаний обновлена',
  ],
  ml_engineer: () => [
    'признаки без утечки таргета',
    'сплиты совпадают с baseline',
    'модель обучается за < 10 мин',
    'ROC-AUC не ниже baseline',
    'logloss не выше baseline',
    'инференс < 5 мс на запрос',
  ],
};

export function buildTests(agent: AgentType, dataset: string): TestResult[] {
  return TESTS[agent](dataset).map((name, i) => ({
    name,
    passed: true,
    durationMs: 120 + ((name.length * 37 + i * 91) % 900),
  }));
}

const AGENT_NAME: Record<AgentType, string> = {
  analyst: 'Analyst',
  data_engineer: 'Data Engineer',
  ml_engineer: 'ML Engineer',
};

const KB_READ: Record<AgentType, (ds: string) => string> = {
  analyst: (ds) => `Схема таблицы ${ds}, «Правила качества данных»`,
  data_engineer: () => '«Как подключать витрину», соглашения по именованию',
  ml_engineer: () => '«Модель CTR: baseline и метрики», схема clicks и impressions',
};

/** Шаги в порядке выполнения. Детали заполняются, когда шаг завершён. */
export function buildSteps(agent: AgentType, dataset: string, attempt: number): AgentStep[] {
  const file = CODE_FILE[agent](dataset);
  const tests = TESTS[agent](dataset).length;
  const defs: [StepKind, AgentStep['agent'], string, string][] = [
    ['route', 'orchestrator', 'Принимаю задачу', `Передаю задачу агенту ${AGENT_NAME[agent]}`],
    ['read_task', agent, 'Читаю задачу', `Цель понятна, данные: ${dataset}`],
    ['read_kb', agent, 'Читаю базу знаний', KB_READ[agent](dataset)],
    ['plan', agent, 'Пишу план', `План из ${buildPlan(agent, dataset).length} пунктов готов`],
    ['code', agent, 'Пишу код', `${file} — ${90 + dataset.length * 7} строк`],
    ['test', agent, 'Гоняю тесты', `${tests}/${tests} тестов прошли`],
    ['commit', agent, 'Сохраняю код в GitHub', `Коммит в ветку agent/${agent}-${dataset}`],
    ['report', agent, 'Пишу отчёт', 'Отчёт с выводами и метриками готов'],
    ['ready', 'orchestrator', 'Готово к проверке', attempt > 1 ? `Попытка ${attempt}: замечания учтены` : 'Жду Human Review'],
  ];
  return defs.map(([kind, who, title, detail], i) => ({
    id: `${kind}-${attempt}-${i}`,
    kind,
    agent: who,
    title,
    detail,
    state: 'pending',
  }));
}

export function buildCommit(taskId: string, agent: AgentType, title: string, dataset: string, attempt: number): Commit {
  const sha = fakeSha(`${taskId}:${attempt}`);
  return {
    sha,
    branch: `agent/${taskId.toLowerCase()}`,
    message: `${taskId}: ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
    url: `${REPO_URL}/commit/${sha}`,
    filesChanged: (dataset.length % 3) + (agent === 'ml_engineer' ? 4 : 2),
  };
}

/** Отчёт по умолчанию для задач, созданных в сессии. */
export function buildReport(agent: AgentType, dataset: string): Report {
  switch (agent) {
    case 'analyst':
      return {
        summary: `Таблица ${dataset} пригодна для работы после очистки: критичных проблем 1, некритичных 2.`,
        findings: [
          'Пропуски: 2,1% в user_agent, 0,4% в geo — некритично',
          'Дубли: 3 812 строк (0,3%) с одинаковым event_id — критично, удалить',
          'Аномалия: всплеск событий ×4 в 03:00–04:00 одного дня — похоже на бота',
        ],
        metrics: [
          { name: 'Строк проверено', value: 1_284_330, better: 'higher' },
          { name: 'Доля дублей', value: 0.3, unit: '%', better: 'lower' },
          { name: 'Доля пропусков', value: 2.5, unit: '%', better: 'lower' },
        ],
        artifacts: [
          { name: `${dataset}_quality.py`, kind: 'py' },
          { name: `${dataset}_quality_report.md`, kind: 'md' },
        ],
      };
    case 'data_engineer':
      return {
        summary: `Источник ${dataset} подключён: таблица создана, загрузка инкрементальная, проверки зелёные.`,
        findings: [
          'Партиционирование по event_date, хранение 180 дней',
          'Ключ: (user_id, event_id), дублей нет',
          'Добавлена статья в базу знаний со схемой и примерами запросов',
        ],
        metrics: [
          { name: 'Строк загружено', value: 412_908, better: 'higher' },
          { name: 'Время загрузки', value: 47, unit: 'с', better: 'lower' },
        ],
        artifacts: [
          { name: 'ddl.sql', kind: 'sql' },
          { name: 'load.sql', kind: 'sql' },
          { name: 'contract.yaml', kind: 'yaml' },
        ],
      };
    case 'ml_engineer':
      return {
        summary: 'Новая модель лучше baseline на отложенной выборке, можно выкатывать на A/B.',
        findings: [
          'Добавлено 6 признаков: частота показов, час суток, CTR пользователя за 7 дней',
          'Наибольший вклад — CTR пользователя за 7 дней',
          'Утечки таргета не найдено, сплиты как у baseline',
        ],
        metrics: [
          { name: 'ROC-AUC', value: 0.781, baseline: 0.764, better: 'higher' },
          { name: 'Logloss', value: 0.412, baseline: 0.428, better: 'lower' },
        ],
        artifacts: [
          { name: 'features.py', kind: 'py' },
          { name: 'train.py', kind: 'py' },
          { name: 'comparison.ipynb', kind: 'ipynb' },
        ],
      };
  }
}

/** Время по шагам в локальной симуляции, мс. */
export const STEP_DURATION_MS: Record<StepKind, number> = {
  route: 1400,
  read_task: 1500,
  read_kb: 2000,
  plan: 2400,
  code: 3400,
  test: 3200,
  commit: 1500,
  report: 2000,
  ready: 600,
};
