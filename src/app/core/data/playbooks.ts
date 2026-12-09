import { AgentStep, AgentType, Commit, Report, StepKind, TestResult } from '../models';
import { fakeSha } from '../utils/id';
import { controlTask, ControlTask, TEAM_REPO_URL } from './control-tasks';
import { kbFilesFor } from './knowledge.data';

/**
 * «Сценарии» агентов для локального режима (без бэкенда).
 * Контрольные задачи берут план, файл результата и тесты из Issue / карточки задачи;
 * для задач, поставленных в чате, — из базы знаний (03_quality_rules, 05_data_marts, 06_ml_models)
 * и тестов ML-проекта (ветка ML, tests/). Цифр результата сценарии не придумывают:
 * их даёт только настоящий агент через бэкенд.
 * Цикл и правила — как в agents/README.md ветки LLM.
 */

/** Таблицы из docs/data_dictionary.md ветки ML + витрины из 05_data_marts.md. */
export const DATASETS = ['users', 'ads', 'rtb_requests', 'impressions', 'mart_ad_performance', 'mart_user_features'] as const;

export const REPO_URL = TEAM_REPO_URL;

/** Правила цикла агента (agents/README.md, ветка LLM). */
export const AGENT_LIMITS = { llmCalls: 25, failedTestRuns: 3 } as const;

export const AGENT_RULES: string[] = [
  'Сначала план (план, спецификация, критерии готовности) — только потом файлы и запуск кода.',
  'Сдать работу можно только после успешного прогона тестов; после правки кода тесты прогоняются заново.',
  'Файлы в tests/ менять нельзя.',
  'Нет автотестов в задаче — агент не начинает работу и сразу отдаёт задачу человеку.',
  `Лимиты: ${AGENT_LIMITS.llmCalls} обращений к модели и ${AGENT_LIMITS.failedTestRuns} упавших прогона тестов — дальше задача уходит на проверку с пометкой, что нужна помощь человека.`,
];

const ROUTES: { agent: AgentType; re: RegExp }[] = [
  { agent: 'ml_engineer', re: /модел|признак|ctr|предсказ|обуч|порог|дрейф|сдвиг|psi|сегмент|baseline|roc|auc|\bml\b/i },
  { agent: 'data_engineer', re: /подключ|витрин|mart_|источник|загруз|etl|пайплайн|батч|kafka|инкремент|идемпотент|\bde\b/i },
  { agent: 'analyst', re: /качеств|дубл|пропуск|аномал|провер|свер|выброс|целостност|quality/i },
];

/** Как Orchestrator выбирает агента в локальном режиме — по ключевым словам (на бэкенде — метка Issue или LLM). */
export function routeAgent(title: string): AgentType {
  return ROUTES.find((r) => r.re.test(title))?.agent ?? 'analyst';
}

export function guessDataset(title: string, agent: AgentType): string {
  const t = title.toLowerCase();
  const named = DATASETS.find((d) => t.includes(d));
  if (named) return named;
  if (/пользоват|профил/.test(t)) return 'users';
  if (/объявлен|реклам|кампани/.test(t)) return agent === 'data_engineer' ? 'mart_ad_performance' : 'ads';
  if (/rtb|аукцион|запрос/.test(t)) return 'rtb_requests';
  if (/показ|клик|ctr|конверс/.test(t)) return 'impressions';
  return agent === 'data_engineer' ? 'new_source' : 'impressions';
}

export function buildPlan(agent: AgentType, dataset: string, taskId?: string): string[] {
  const c = controlTask(taskId);
  if (c) return c.plan;
  switch (agent) {
    case 'analyst':
      return [
        `Найти схему ${dataset} в 02_tables.md и правила в 03_quality_rules.md`,
        'Проверить полноту и уникальность ключей',
        'Проверить валидность значений, диапазонов и категорий',
        'Проверить согласованность и ссылочную целостность',
        'Зафиксировать проблемные строки: количество, доля, примеры ID; прогнать автотесты',
      ];
    case 'data_engineer':
      return [
        `Extract: прочитать ${dataset} с обработкой пустых и битых записей`,
        'Transform: привести типы и названия колонок к 02_tables.md, дедуплицировать по ключу',
        'Load: сохранить результат идемпотентно — повторный запуск не создаёт дублей',
        'Прогнать автотесты',
      ];
    case 'ml_engineer':
      return [
        'Зафиксировать baseline-метрику модели CTR (target — impressions.clicked)',
        'Изменить признаки или модель без утечки: без clicked, converted и идентификаторов',
        'Обучить с тем же seed и тем же разбиением train / validation / test',
        'Сравнить «было → стало» и прогнать автотесты, не меняя tests/',
      ];
  }
}

const CODE_FILE: Record<AgentType, (ds: string) => string> = {
  analyst: (ds) => `analytics/dq_${ds}.py`,
  data_engineer: (ds) => `de/${ds}.py`,
  ml_engineer: () => 'src/mts_ml/features.py',
};

/** Тесты ML-проекта (ветка ML, tests/) — для задач, поставленных в чате. */
const PROJECT_TESTS: Record<AgentType, string[]> = {
  analyst: [
    'test_validation.py::test_validator_detects_invalid_age_bid_and_foreign_key',
    'test_validation.py::test_validator_detects_duplicate_primary_key',
    'test_validation.py::test_validator_detects_invalid_category',
    'test_validation.py::test_validator_detects_null_required_value',
    'test_validation.py::test_validator_detects_inconsistent_campaign_dates',
    'test_validation.py::test_validator_detects_request_impression_mismatch',
  ],
  data_engineer: [
    'test_synthetic_data.py::test_generator_is_deterministic',
    'test_synthetic_data.py::test_generator_produces_expected_population_and_valid_links',
    'test_synthetic_data.py::test_conversions_only_follow_clicks',
    'test_validation.py::test_validator_returns_clear_errors_for_missing_table',
    'test_validation.py::test_validator_detects_duplicate_primary_key',
  ],
  ml_engineer: [
    'test_features.py::test_feature_engineering_is_leakage_safe',
    'test_features.py::test_base_and_engineered_feature_sets_differ',
    'test_features.py::test_engineered_features_do_not_reduce_auc_on_fixed_demo_seed',
    'test_modeling.py::test_temporal_split_is_ordered',
    'test_modeling.py::test_threshold_search_returns_valid_threshold',
    'test_modeling.py::test_ctr_model_beats_random_ranker',
  ],
};

function testNames(agent: AgentType, c?: ControlTask): string[] {
  return c?.tests ?? PROJECT_TESTS[agent];
}

export function buildTests(agent: AgentType, _dataset: string, taskId?: string): TestResult[] {
  return testNames(agent, controlTask(taskId)).map((name, i) => ({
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

/** Шаги в порядке выполнения (StepKind — как в логе агента). Детали заполняются, когда шаг завершён. */
export function buildSteps(agent: AgentType, dataset: string, attempt: number, taskId?: string): AgentStep[] {
  const c = controlTask(taskId);
  const file = c?.resultFile ?? CODE_FILE[agent](dataset);
  const tests = testNames(agent, c).length;
  const command = c?.testCommand ?? 'pytest';
  const branch = taskId ? `agent/${taskId.toLowerCase()}` : `agent/${agent}`;
  const defs: [StepKind, AgentStep['agent'], string, string][] = [
    ['route', 'orchestrator', 'Принимаю задачу', `Передаю задачу агенту ${AGENT_NAME[agent]}${c ? ` (метка Issue #${c.issue})` : ''}`],
    ['read_task', agent, 'Читаю задачу', c ? `Входные данные: ${c.inputs || dataset}` : `Цель понятна, данные: ${dataset}`],
    ['read_kb', agent, 'Читаю базу знаний', kbFilesFor(agent).join(', ')],
    ['plan', agent, 'Пишу план', `План из ${buildPlan(agent, dataset, taskId).length} пунктов и критерии готовности`],
    ['code', agent, 'Пишу код', file],
    ['test', agent, 'Гоняю тесты', `${command}: ${tests}/${tests} прошли`],
    ['commit', agent, 'Сохраняю код в GitHub', `Ветка ${branch}`],
    ['report', agent, 'Пишу отчёт', 'Отчёт для проверки человеком готов'],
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

const fileName = (path: string) => path.split('/').pop() ?? path;

/**
 * Отчёт локальной симуляции: что сделано и по каким критериям, без выдуманных цифр.
 * Контрольная задача — критерии из Issue / карточки; задача из чата — правила базы знаний.
 */
export function buildReport(agent: AgentType, dataset: string, taskId?: string): Report {
  const c = controlTask(taskId);
  const file = c?.resultFile ?? CODE_FILE[agent](dataset);
  const artifacts: Report['artifacts'] = [
    { name: fileName(file), kind: 'py' },
    { name: 'report.md', kind: 'md' },
  ];
  if (c) {
    return {
      summary: `Код в ${file}, автотесты прошли (${c.testCommand}). Ниже — критерии приёмки из задачи.`,
      findings: c.acceptance,
      metrics: [],
      artifacts,
    };
  }
  const findings: Record<AgentType, string[]> = {
    analyst: [
      'Полнота: ключи без NULL / NaN / пустых строк',
      'Уникальность первичных ключей и событий',
      'Валидность значений, диапазонов и категорий по 02_tables.md',
      'Согласованность и ссылочная целостность между таблицами',
    ],
    data_engineer: [
      'Extract: пустые и битые записи не роняют загрузку',
      'Transform: типы и названия колонок по 02_tables.md, дедупликация по ключу',
      'Load: повторный запуск не создаёт дублей',
    ],
    ml_engineer: [
      'Нет утечки: clicked, converted и идентификаторы не используются как признаки',
      'Тот же seed и то же хронологическое разбиение, что у baseline',
      'Файлы tests/ не менялись',
    ],
  };
  return {
    summary: `${AGENT_NAME[agent]}: ${dataset} — код в ${file}, автотесты ML-проекта прошли.`,
    findings: findings[agent],
    metrics: [],
    artifacts,
  };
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
