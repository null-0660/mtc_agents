import { AgentType } from './agent.model';

export interface DayPoint {
  label: string;
  value: number;
}

export interface DashboardMetrics {
  total: number;
  accepted: number;
  inProgress: number;
  onReview: number;
  /** Принято с первой попытки / завершённые проверкой, 0..1. Цель ≥ 0.8. */
  successRate: number;
  successTarget: number;
  agentsOnline: number;
  agentsTotal: number;
  avgAgentMin: number;
  avgHumanMin: number;
  testsPassed: number;
  testsTotal: number;
  perAgent: Record<AgentType, { total: number; successRate: number; load: number }>;
  daily: DayPoint[];
}
