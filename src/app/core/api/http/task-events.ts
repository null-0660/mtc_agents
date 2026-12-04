import { AgentStep, Task, TaskStatus, TestResult } from '../../models';

/** События live-потока задач (SSE /tasks/stream). */
export type TaskStreamEvent =
  | { type: 'task.updated'; task: Task }
  | { type: 'task.deleted'; taskId: string }
  | { type: 'step.started' | 'step.finished'; taskId: string; step: AgentStep }
  | { type: 'test.result'; taskId: string; test: TestResult }
  | { type: 'task.status'; taskId: string; status: TaskStatus };

/** Применяет событие к списку задач (без мутаций). */
export function applyTaskEvent(tasks: Task[], e: TaskStreamEvent): Task[] {
  switch (e.type) {
    case 'task.updated':
      return upsert(tasks, e.task);
    case 'task.deleted':
      return tasks.filter((t) => t.id !== e.taskId);
    case 'step.started':
    case 'step.finished':
      return patch(tasks, e.taskId, (t) => ({ ...t, steps: upsertBy(t.steps, e.step, (s) => s.id) }));
    case 'test.result':
      return patch(tasks, e.taskId, (t) => ({ ...t, tests: upsertBy(t.tests, e.test, (x) => x.name) }));
    case 'task.status':
      return patch(tasks, e.taskId, (t) => ({ ...t, status: e.status }));
    default:
      return tasks;
  }
}

export function upsert(tasks: Task[], task: Task): Task[] {
  return tasks.some((t) => t.id === task.id)
    ? tasks.map((t) => (t.id === task.id ? task : t))
    : [task, ...tasks];
}

function patch(tasks: Task[], id: string, fn: (t: Task) => Task): Task[] {
  return tasks.map((t) => (t.id === id ? { ...fn(t), updatedAt: new Date().toISOString() } : t));
}

function upsertBy<T>(list: T[], item: T, key: (x: T) => string): T[] {
  const k = key(item);
  return list.some((x) => key(x) === k) ? list.map((x) => (key(x) === k ? item : x)) : [...list, item];
}
