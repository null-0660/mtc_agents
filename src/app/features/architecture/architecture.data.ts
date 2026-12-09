import { AgentId, AgentType } from '../../core/models';

/**
 * Контент страницы «Архитектура» — статичное описание системы, не доменные данные.
 * Координаты — во viewBox 720×430 SVG-схемы.
 */

export type InfraId = 'task_tracker' | 'knowledge_base' | 'database' | 'human_review' | 'repository' | 'execution';
export type NodeId = AgentId | InfraId;

export interface ArchNode {
  id: NodeId;
  title: string;
  subtitle: string;
  kind: 'agent' | 'infra';
  x: number;
  y: number;
  description: string;
  functions: string[];
  links: NodeId[];
}

export const INFRA_W = 150;
export const INFRA_H = 50;

export const ARCH_NODES: ArchNode[] = [
  {
    id: 'orchestrator', title: 'Orchestrator', subtitle: 'Маршрутизация', kind: 'agent', x: 360, y: 128,
    description: 'Берёт задачу с доски GitHub Issues, выбирает агента по метке (quality / de / ml), без метки — через LLM по тексту, и отдаёт результат на Human Review.',
    functions: ['Выбор агента по метке или LLM', 'Передача контекста из базы знаний', 'Контроль статуса и таймаутов', 'Отправка на Human Review'],
    links: ['task_tracker', 'analyst', 'data_engineer', 'ml_engineer', 'human_review'],
  },
  {
    id: 'analyst', title: 'Analyst', subtitle: 'Качество данных', kind: 'agent', x: 282, y: 252,
    description: 'Проверяет качество данных по 03_quality_rules.md: полнота, уникальность, валидность, согласованность, ссылочная целостность.',
    functions: ['Пропуски и дубли', 'Диапазоны и категории', 'Логика RTB и воронки', 'Ссылочная целостность'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'data_engineer', title: 'Data Engineer', subtitle: 'Новые источники', kind: 'agent', x: 438, y: 252,
    description: 'Подключает новый источник и собирает витрины: чтение, приведение к 02_tables.md, идемпотентная загрузка.',
    functions: ['Новый источник (CSV / Parquet / батчи JSON)', 'Витрины mart_ad_performance, mart_user_features', 'Дедупликация и идемпотентность', 'Автотесты pytest'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'ml_engineer', title: 'ML Engineer', subtitle: 'Улучшение модели', kind: 'agent', x: 360, y: 340,
    description: 'Улучшает модель CTR (target — impressions.clicked): признаки без утечки, тот же seed и разбиение, «было → стало».',
    functions: ['Фиксация baseline', 'Признаки без утечки', 'Порог и мониторинг сдвига', 'Сравнение с baseline'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'task_tracker', title: 'Task Tracker', subtitle: 'Приём и статус задач', kind: 'infra', x: 20, y: 40,
    description: 'GitHub Issues: задачи с метками quality / de / ml, статусы new → in_progress → review → accepted / rework.',
    functions: ['Создание задач', 'Статусы и доска', 'История и подписи'], links: ['orchestrator'],
  },
  {
    id: 'knowledge_base', title: 'Knowledge Base', subtitle: 'Контекст и знания', kind: 'infra', x: 20, y: 190,
    description: 'knowledge_base/ команды: источники, схемы таблиц, правила качества, витрины, ML-модели, правила команды — агент ищет в ней перед работой.',
    functions: ['Источники и схемы таблиц', 'Правила качества данных', 'Витрины и ML-модели'], links: ['analyst', 'data_engineer', 'ml_engineer'],
  },
  {
    id: 'database', title: 'Database', subtitle: 'Источники данных', kind: 'infra', x: 20, y: 340,
    description: 'Синтетические рекламные данные: пользователи, объявления, RTB-запросы и показы (с флагами clicked и converted).',
    functions: ['users, ads', 'rtb_requests, impressions', 'Витрины mart_*'], links: ['analyst', 'data_engineer', 'ml_engineer'],
  },
  {
    id: 'human_review', title: 'Human Review', subtitle: 'Проверка человеком', kind: 'infra', x: 550, y: 40,
    description: 'Человек смотрит отчёт, тесты и коммит и жмёт «Принять» или «Вернуть на доработку».',
    functions: ['Принять', 'Вернуть с комментарием', 'Подпись автора и времени'], links: ['orchestrator'],
  },
  {
    id: 'repository', title: 'Repository', subtitle: 'Код в GitHub', kind: 'infra', x: 550, y: 190,
    description: 'Каждая задача — своя ветка и коммит. Ссылка на коммит — в карточке задачи.',
    functions: ['Ветка agent/<task-id>', 'Коммит с ID задачи', 'История изменений'], links: ['analyst', 'data_engineer', 'ml_engineer'],
  },
  {
    id: 'execution', title: 'Execution & Testing', subtitle: 'Среда выполнения', kind: 'infra', x: 550, y: 340,
    description: 'Изолированный запуск кода агента и pytest. Сдать работу можно только после зелёных тестов; после 3 упавших прогонов задача уходит человеку с пометкой «нужна помощь».',
    functions: ['Песочница (Docker)', 'pytest, tests/ не меняются', 'Лог шагов JSONL'], links: ['analyst', 'data_engineer', 'ml_engineer'],
  },
];

export type RouteId = 'full' | AgentType;

export interface ArchRoute {
  id: RouteId;
  label: string;
  description: string;
  /** Пары [откуда, куда] по порядку — шаги маршрута. */
  hops: [NodeId, NodeId][];
}

function agentRoute(agent: AgentType, label: string, description: string): ArchRoute {
  return {
    id: agent,
    label,
    description,
    hops: [
      ['task_tracker', 'orchestrator'],
      ['orchestrator', agent],
      [agent, 'knowledge_base'],
      [agent, 'database'],
      [agent, 'execution'],
      [agent, 'repository'],
      ['orchestrator', 'human_review'],
    ],
  };
}

export const ARCH_ROUTES: ArchRoute[] = [
  {
    id: 'full',
    label: 'Полный маршрут',
    description: 'Задача из трекера → Orchestrator → один из трёх агентов → тесты и коммит → Human Review.',
    hops: [
      ['task_tracker', 'orchestrator'],
      ['orchestrator', 'analyst'],
      ['orchestrator', 'data_engineer'],
      ['orchestrator', 'ml_engineer'],
      ['ml_engineer', 'execution'],
      ['data_engineer', 'repository'],
      ['orchestrator', 'human_review'],
    ],
  },
  agentRoute('analyst', 'Data Analysis', 'Проверка качества таблицы: от задачи до отчёта о нарушенных правилах и автотестов.'),
  agentRoute('data_engineer', 'Data Engineering', 'Подключение нового источника или сборка витрины: загрузка, дедупликация, автотесты.'),
  agentRoute('ml_engineer', 'Machine Learning', 'Улучшение модели: признаки, обучение, сравнение с baseline и решение человека.'),
];

export const NODE_TITLE: Record<NodeId, string> = Object.fromEntries(ARCH_NODES.map((n) => [n.id, n.title])) as Record<
  NodeId,
  string
>;
