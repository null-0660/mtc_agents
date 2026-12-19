import { effect, inject, Injectable, untracked } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { delay, distinctUntilChanged, map, Observable, of, throwError } from 'rxjs';
import { CommentKind, NewTaskInput, Task, TaskEvent } from '../models';
import { SessionService } from '../services/session.service';
import { guessDataset, routeAgent } from '../data/playbooks';
import { newTaskId, uid } from '../utils/id';
import { OrchestratorReply, TaskApi } from './task.api';
import { ORCHESTRATOR_ABOUT, orchestratorIntent } from '../utils/orchestrator-intent';
import { LocalAgentRunner } from './local-agent-runner';
import { createControlTasks } from '../data/seed-tasks';

/** Сколько такая задача занимает у человека (замеры команды на контрольных задачах), минуты. */
const HUMAN_ESTIMATE_MIN = { analyst: 25, data_engineer: 30, ml_engineer: 40 } as const;

@Injectable()
export class LocalTaskApi extends TaskApi {
  private readonly session = inject(SessionService);
  private readonly runner = inject(LocalAgentRunner);
  private readonly tasks$ = toObservable(this.session.tasks);

  constructor() {
    super();
    // Новая/загруженная сессия → продолжаем задачи, которые были «в работе».
    let lastSessionId: string | null = null;
    effect(() => {
      const s = this.session.session();
      untracked(() => {
        if (!s) {
          this.runner.stopAll();
          lastSessionId = null;
          return;
        }
        if (s.id === lastSessionId) return;
        lastSessionId = s.id;
        this.runner.stopAll();
        s.tasks.filter((t) => t.status === 'in_progress').forEach((t) => this.runner.resume(t.id));
      });
    });
  }

  list(): Observable<Task[]> {
    return this.tasks$;
  }

  get(id: string): Observable<Task | undefined> {
    return this.tasks$.pipe(
      map((tasks) => tasks.find((t) => t.id === id)),
      distinctUntilChanged(),
    );
  }

  loadControlSet(): Observable<number> {
    const user = this.session.user();
    if (!user) return throwError(() => new Error('Нет сессии'));
    let added = 0;
    this.session.updateTasks((tasks) => {
      const have = new Set(tasks.map((t) => t.id));
      const fresh = createControlTasks(user).filter((t) => !have.has(t.id));
      added = fresh.length;
      return [...tasks, ...fresh];
    });
    return of(added);
  }

  create(input: NewTaskInput): Observable<Task> {
    const user = this.session.user();
    if (!user) return throwError(() => new Error('Нет сессии'));
    const now = new Date().toISOString();
    const agentGuess = input.requestedAgent ?? routeAgent(input.title);
    const task: Task = {
      id: newTaskId(),
      title: input.title.trim(),
      description: [input.description?.trim(), input.attachment ? `Вложение: ${input.attachment}` : '']
        .filter(Boolean)
        .join('\n'),
      agent: null,
      requestedAgent: input.requestedAgent,
      status: 'new',
      dataset: guessDataset(input.title, agentGuess),
      created: { by: user, at: now },
      updatedAt: now,
      attempt: 1,
      plan: [],
      steps: [],
      tests: [],
      commit: null,
      report: null,
      comments: [],
      events: [{ id: uid('e_'), type: 'created', text: 'Создал задачу', actor: user.name, actorKind: 'human', at: now }],
      agentDurationMin: null,
      humanEstimateMin: HUMAN_ESTIMATE_MIN[agentGuess],
    };
    this.session.updateTasks((tasks) => [task, ...tasks]);
    this.runner.start(task.id);
    return of(this.find(task.id) ?? task);
  }

  run(id: string): Observable<Task> {
    this.runner.start(id);
    return this.result(id);
  }

  accept(id: string, comment?: string): Observable<Task> {
    this.decide(id, 'accept', comment?.trim() || 'Принято.');
    return this.result(id);
  }

  requestRework(id: string, comment: string): Observable<Task> {
    this.decide(id, 'rework', comment.trim());
    // Агент сам перезапускается с учётом комментария.
    setTimeout(() => this.runner.start(id), 1500);
    return this.result(id);
  }

  addComment(id: string, text: string): Observable<Task> {
    this.decide(id, 'comment', text.trim());
    // Вопрос в чате задачи — Orchestrator отвечает справкой
    if (this.find(id)?.status !== 'in_progress' && orchestratorIntent(text) === 'chat') {
      setTimeout(() => this.orchestratorSays(id, ORCHESTRATOR_ABOUT), 600);
    }
    return this.result(id);
  }

  ask(text: string, forceChat = false): Observable<OrchestratorReply> {
    const reply: OrchestratorReply =
      !forceChat && orchestratorIntent(text) === 'task' ? { kind: 'task' } : { kind: 'chat', reply: ORCHESTRATOR_ABOUT };
    return of(reply).pipe(delay(reply.kind === 'chat' ? 500 : 0));
  }

  remove(id: string): Observable<void> {
    if (this.find(id)?.status === 'in_progress') {
      return throwError(() => new Error('Агент сейчас работает над задачей — дождитесь окончания'));
    }
    this.session.updateTasks((tasks) => tasks.filter((t) => t.id !== id));
    return of(undefined);
  }

  private orchestratorSays(id: string, text: string): void {
    const by = { id: 'orchestrator', name: 'Orchestrator', initials: 'OR' };
    const at = new Date().toISOString();
    this.session.updateTask(id, (t) => ({
      ...t,
      comments: [...t.comments, { id: uid('c_'), kind: 'comment', text, created: { by, at } }],
    }));
  }

  importFromGithub(): Observable<Task> {
    return throwError(() => new Error('Импорт из GitHub доступен только при работе с бэкендом.'));
  }

  private decide(id: string, kind: CommentKind, text: string): void {
    const user = this.session.user();
    if (!user) return;
    const at = new Date().toISOString();
    const typeText: Record<CommentKind, [TaskEvent['type'], string]> = {
      accept: ['accepted', 'Принял результат'],
      rework: ['rework', 'Вернул на доработку'],
      comment: ['comment', 'Оставил комментарий'],
    };
    const [type, eventText] = typeText[kind];
    this.session.updateTask(id, (t) => ({
      ...t,
      status: kind === 'accept' ? 'accepted' : kind === 'rework' ? 'rework' : t.status,
      comments: [...t.comments, { id: uid('c_'), kind, text, created: { by: user, at } }],
      events: [...t.events, { id: uid('e_'), type, text: eventText, actor: user.name, actorKind: 'human', at }],
    }));
  }

  private find(id: string): Task | undefined {
    return this.session.tasks().find((t) => t.id === id);
  }

  private result(id: string): Observable<Task> {
    const t = this.find(id);
    return t ? of(t) : throwError(() => new Error(`Задача ${id} не найдена`));
  }
}
