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
    description: 'Читает задачу из трекера, выбирает агента, следит за шагами и отдаёт результат на Human Review.',
    functions: ['Разбор задачи и выбор агента', 'Передача контекста из базы знаний', 'Контроль статуса и таймаутов', 'Отправка на Human Review'],
    links: ['task_tracker', 'analyst', 'data_engineer', 'ml_engineer', 'human_review'],
  },
  {
    id: 'analyst', title: 'Analyst', subtitle: 'Качество данных', kind: 'agent', x: 282, y: 252,
    description: 'Проверяет качество данных: пропуски, дубли, аномалии — и объясняет, что критично.',
    functions: ['Профилирование таблиц', 'Поиск дублей и пропусков', 'Поиск аномалий по времени', 'Data quality-отчёт'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'data_engineer', title: 'Data Engineer', subtitle: 'Новые источники', kind: 'agent', x: 438, y: 252,
    description: 'Подключает новую витрину или таблицу: контракт, DDL, загрузка, проверки, статья в базе знаний.',
    functions: ['Контракт и DDL', 'Инкрементальная загрузка', 'Проверки схемы и ключей', 'Документация в базе знаний'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'ml_engineer', title: 'ML Engineer', subtitle: 'Улучшение модели', kind: 'agent', x: 360, y: 340,
    description: 'Строит признаки, переобучает модель и сравнивает её с базовой метрикой.',
    functions: ['Фиксация baseline', 'Новые признаки', 'Обучение и валидация', 'Сравнение с baseline'],
    links: ['orchestrator', 'knowledge_base', 'database', 'execution', 'repository'],
  },
  {
    id: 'task_tracker', title: 'Task Tracker', subtitle: 'Приём и статус задач', kind: 'infra', x: 20, y: 40,
    description: 'Задачи, статусы (Новые → В работе → Готово к проверке → Принято), авторы и история.',
    functions: ['Создание задач', 'Статусы и доска', 'История и подписи'], links: ['orchestrator'],
  },
  {
    id: 'knowledge_base', title: 'Knowledge Base', subtitle: 'Контекст и знания', kind: 'infra', x: 20, y: 190,
    description: 'Схемы таблиц, правила качества данных, соглашения — агент читает их перед работой.',
    functions: ['Схемы таблиц', 'Правила и чек-листы', 'Прошлые решения'], links: ['analyst', 'data_engineer', 'ml_engineer'],
  },
  {
    id: 'database', title: 'Database', subtitle: 'Источники данных', kind: 'infra', x: 20, y: 340,
    description: 'Синтетические рекламные данные: пользователи, показы, клики, RTB-запросы, витрины.',
    functions: ['users, impressions, clicks', 'rtb_requests', 'Новые витрины'], links: ['analyst', 'data_engineer', 'ml_engineer'],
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
    description: 'Изолированный запуск кода агента и тестов. Без зелёных тестов задача не уходит на проверку.',
    functions: ['Песочница', 'Автотесты', 'Логи запуска'], links: ['analyst', 'data_engineer', 'ml_engineer'],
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
  agentRoute('analyst', 'Data Analysis', 'Проверка качества таблицы: от запроса до отчёта о пропусках, дублях и аномалиях.'),
  agentRoute('data_engineer', 'Data Engineering', 'Подключение нового источника: контракт, загрузка, проверки, документация.'),
  agentRoute('ml_engineer', 'Machine Learning', 'Улучшение модели: признаки, обучение, сравнение с baseline и решение человека.'),
];

export const NODE_TITLE: Record<NodeId, string> = Object.fromEntries(ARCH_NODES.map((n) => [n.id, n.title])) as Record<
  NodeId,
  string
>;
