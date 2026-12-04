import { AgentId, AgentProfile } from '../models';

export const AGENT_PROFILES: Record<AgentId, AgentProfile> = {
  orchestrator: {
    id: 'orchestrator',
    name: 'Orchestrator',
    role: 'Принимает задачу и выбирает агента',
    description:
      'Превращает запрос в план: выбирает агента, распределяет работу и контролирует результат до Human Review.',
    skills: ['Разбор задачи', 'Маршрутизация', 'Контроль статуса', 'Сводный отчёт'],
    colorVar: '--agent-orchestrator',
  },
  analyst: {
    id: 'analyst',
    name: 'Analyst',
    role: 'Проверяет качество данных',
    description: 'Ищет пропуски, дубли и аномалии в таблицах, объясняет, что не так и насколько это критично.',
    skills: ['Пропуски и дубли', 'Аномалии', 'Сверка таблиц', 'Data quality-отчёт'],
    colorVar: '--agent-analyst',
  },
  data_engineer: {
    id: 'data_engineer',
    name: 'Data Engineer',
    role: 'Подключает новые источники данных',
    description: 'Подключает новую витрину или таблицу: схема, загрузка, проверки, документация в базе знаний.',
    skills: ['Новые витрины', 'ETL / инкрементальная загрузка', 'Схемы и контракты', 'SQL'],
    colorVar: '--agent-data-engineer',
  },
  ml_engineer: {
    id: 'ml_engineer',
    name: 'ML Engineer',
    role: 'Улучшает ML-модель',
    description: 'Добавляет признаки, переобучает модель и сравнивает её с базовой метрикой.',
    skills: ['Новые признаки', 'Обучение', 'Сравнение с baseline', 'Калибровка'],
    colorVar: '--agent-ml-engineer',
  },
};
