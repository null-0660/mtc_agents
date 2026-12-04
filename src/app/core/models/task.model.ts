import { AgentId, AgentType } from './agent.model';
import { Stamp } from './session.model';

/**
 * Жизненный цикл задачи:
 * new → in_progress → review → accepted
 *                        └→ rework → in_progress → review …
 */
export type TaskStatus = 'new' | 'in_progress' | 'review' | 'accepted' | 'rework';

export type StepKind =
  | 'route' // Orchestrator выбрал агента
  | 'read_task'
  | 'read_kb'
  | 'plan'
  | 'code'
  | 'test'
  | 'commit'
  | 'report'
  | 'ready';

export type StepState = 'pending' | 'running' | 'done' | 'error';

export interface AgentStep {
  id: string;
  kind: StepKind;
  agent: AgentId;
  title: string;
  /** Что агент написал по итогам шага. */
  detail: string;
  state: StepState;
  startedAt?: string;
  finishedAt?: string;
}

export interface TestResult {
  name: string;
  passed: boolean;
  durationMs: number;
}

export interface ReportMetric {
  name: string;
  value: number;
  baseline?: number;
  unit?: string;
  /** Что считается улучшением. */
  better: 'higher' | 'lower';
}

export interface Artifact {
  name: string;
  kind: 'py' | 'sql' | 'csv' | 'md' | 'yaml' | 'ipynb';
}

export interface Report {
  summary: string;
  findings: string[];
  metrics: ReportMetric[];
  artifacts: Artifact[];
}

export interface Commit {
  sha: string;
  branch: string;
  message: string;
  url: string;
  filesChanged: number;
}

export type CommentKind = 'comment' | 'accept' | 'rework';

export interface TaskComment {
  id: string;
  kind: CommentKind;
  text: string;
  created: Stamp;
}

export type TaskEventType =
  | 'created'
  | 'routed'
  | 'started'
  | 'review'
  | 'accepted'
  | 'rework'
  | 'comment';

export interface TaskEvent {
  id: string;
  type: TaskEventType;
  text: string;
  /** Человек (Author.name) или агент (AgentId). */
  actor: string;
  actorKind: 'human' | 'agent';
  at: string;
}

export interface Task {
  /** Уникальный ID, например TRI-001 (стартовые) или TRI-7K3F9Q (созданные в сессии). */
  id: string;
  title: string;
  description: string;
  /** null — Orchestrator ещё не выбрал агента. */
  agent: AgentType | null;
  /** Явный выбор человека («Все агенты» = null → решает Orchestrator). */
  requestedAgent: AgentType | null;
  status: TaskStatus;
  dataset: string;
  created: Stamp;
  updatedAt: string;
  attempt: number;
  plan: string[];
  steps: AgentStep[];
  tests: TestResult[];
  commit: Commit | null;
  report: Report | null;
  comments: TaskComment[];
  events: TaskEvent[];
  /** Время агента от старта до «Готово к проверке», минуты. */
  agentDurationMin: number | null;
  /** Сколько такая задача занимает у человека (оценка команды), минуты. */
  humanEstimateMin: number;
}

export interface NewTaskInput {
  title: string;
  description?: string;
  requestedAgent: AgentType | null;
  attachment?: string;
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  review: 'Готово к проверке',
  accepted: 'Принято',
  rework: 'На доработке',
};
