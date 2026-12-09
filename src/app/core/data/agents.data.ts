import { AgentId, AgentProfile } from '../models';

export const AGENT_PROFILES: Record<AgentId, AgentProfile> = {
  orchestrator: {
    id: 'orchestrator',
    name: 'Orchestrator',
    role: 'Принимает задачу и выбирает агента',
    description:
      'Выбирает агента по метке задачи (quality / de / ml), без метки — через LLM по тексту, и ведёт задачу до Human Review.',
    skills: ['Разбор задачи', 'Маршрутизация по меткам', 'Контроль статуса', 'Сводный отчёт'],
    colorVar: '--agent-orchestrator',
  },
  analyst: {
    id: 'analyst',
    name: 'Analyst',
    role: 'Проверяет качество данных',
    description: 'Проверяет таблицы users, ads, rtb_requests, impressions по правилам качества: пропуски, дубли, диапазоны, логика, связи.',
    skills: ['Пропуски и дубли', 'Диапазоны и категории', 'Ссылочная целостность', 'Data quality-отчёт'],
    colorVar: '--agent-analyst',
  },
  data_engineer: {
    id: 'data_engineer',
    name: 'Data Engineer',
    role: 'Подключает новые источники данных',
    description: 'Подключает новые источники и собирает витрины: чтение, приведение к схеме, идемпотентная загрузка.',
    skills: ['Новые источники', 'Витрины mart_*', 'Батчи JSON', 'Идемпотентность'],
    colorVar: '--agent-data-engineer',
  },
  ml_engineer: {
    id: 'ml_engineer',
    name: 'ML Engineer',
    role: 'Улучшает ML-модель',
    description: 'Улучшает модель CTR: признаки без утечки, порог классификации, мониторинг сдвига; сравнивает с базовой метрикой.',
    skills: ['Признаки без утечки', 'Порог классификации', 'Мониторинг сдвига', 'Сравнение с baseline'],
    colorVar: '--agent-ml-engineer',
  },
};
