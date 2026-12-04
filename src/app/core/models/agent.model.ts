/** Три исполнителя, которым Orchestrator отдаёт задачи. */
export type AgentType = 'analyst' | 'data_engineer' | 'ml_engineer';

/** Все участники команды, включая Orchestrator. */
export type AgentId = 'orchestrator' | AgentType;

export const AGENT_TYPES: readonly AgentType[] = ['analyst', 'data_engineer', 'ml_engineer'];
export const AGENT_IDS: readonly AgentId[] = ['orchestrator', ...AGENT_TYPES];

export type AgentState = 'idle' | 'working';

export interface AgentProfile {
  id: AgentId;
  name: string;
  /** Короткая роль для подписи/тултипа. */
  role: string;
  description: string;
  skills: string[];
  /** CSS-переменная цвета вершины/бейджа. */
  colorVar: string;
}

/** Агрегированный статус агента (считается из задач). */
export interface AgentStatus extends AgentProfile {
  state: AgentState;
  currentTaskId: string | null;
  tasksTotal: number;
  tasksAccepted: number;
  /** Доля задач, принятых с первой попытки, 0..1. */
  successRate: number;
  avgDurationMin: number;
}
