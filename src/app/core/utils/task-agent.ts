import { AgentType, Task, TaskLabel } from '../models';

const AGENT_BY_LABEL: Record<TaskLabel, AgentType> = { quality: 'analyst', de: 'data_engineer', ml: 'ml_engineer' };
const LABEL_BY_AGENT: Record<AgentType, TaskLabel> = { analyst: 'quality', data_engineer: 'de', ml_engineer: 'ml' };

/** Метка задачи (quality / de / ml): из GitHub Issue, иначе — по агенту. */
export function taskLabel(t: Task): TaskLabel | null {
  if (t.label) return t.label;
  const agent = t.agent ?? t.requestedAgent;
  return agent ? LABEL_BY_AGENT[agent] : null;
}

/** Агент задачи: назначенный, выбранный человеком или — до запуска — по метке Issue. */
export function taskAgent(t: Task): AgentType | null {
  return t.agent ?? t.requestedAgent ?? (t.label ? AGENT_BY_LABEL[t.label] ?? null : null);
}

/**
 * Задачи, с которыми работал сам пользователь: созданные им в чате или импортированные
 * и уже запущенные/обсуждённые. Нетронутые задачи из GitHub Issues сюда не попадают —
 * у нового пользователя список пуст. Сортировка — по последнему изменению.
 */
export function recentWork(tasks: readonly Task[], me: string | number | null | undefined, limit: number): Task[] {
  if (me == null) return [];
  return tasks
    .filter((t) => String(t.created.by.id) === String(me))
    .filter((t) => !t.source || t.events.some((e) => e.type !== 'created'))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}
