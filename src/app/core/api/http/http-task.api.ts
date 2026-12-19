import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { distinctUntilChanged, map, merge, Observable, scan, shareReplay, Subject, tap } from 'rxjs';
import { NewTaskInput, Task } from '../../models';
import { GithubIssueRef, OrchestratorReply, TaskApi } from '../task.api';
import { ApiUrl } from './api-url';
import { eventStream } from './event-stream';
import { applyTaskEvent, TaskStreamEvent, upsert } from './task-events';

type Change = { type: 'reset'; tasks: Task[] } | { type: 'upsert'; task: Task } | TaskStreamEvent;

/**
 * Задачи с бэкенда: GET /tasks + live-поток SSE /tasks/stream.
 * Ответы на действия (create/accept/…) сразу попадают в общий список.
 */
@Injectable()
export class HttpTaskApi extends TaskApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);
  private readonly local$ = new Subject<Change>();

  private readonly tasks$: Observable<Task[]> = merge(
    this.http.get<Task[]>(this.url.to('/tasks')).pipe(map((tasks): Change => ({ type: 'reset', tasks }))),
    eventStream<TaskStreamEvent>(this.url.to('/tasks/stream')),
    this.local$,
  ).pipe(
    scan((tasks: Task[], c: Change) => {
      if (c.type === 'reset') return c.tasks;
      if (c.type === 'upsert') return upsert(tasks, c.task);
      return applyTaskEvent(tasks, c);
    }, []),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  list(): Observable<Task[]> {
    return this.tasks$;
  }

  get(id: string): Observable<Task | undefined> {
    return this.tasks$.pipe(
      map((tasks) => tasks.find((t) => t.id === id)),
      distinctUntilChanged(),
    );
  }

  create(input: NewTaskInput): Observable<Task> {
    return this.post('/tasks', input);
  }

  run(id: string): Observable<Task> {
    return this.post(`/tasks/${id}/run`, {});
  }

  accept(id: string, comment?: string): Observable<Task> {
    return this.post(`/tasks/${id}/accept`, { comment });
  }

  requestRework(id: string, comment: string): Observable<Task> {
    return this.post(`/tasks/${id}/rework`, { comment });
  }

  addComment(id: string, text: string): Observable<Task> {
    return this.post(`/tasks/${id}/comments`, { text });
  }

  ask(text: string, forceChat = false): Observable<OrchestratorReply> {
    return this.http.post<OrchestratorReply>(this.url.to('/chat'), { text, forceChat });
  }

  loadControlSet(): Observable<number> {
    return this.http.post<Task[]>(this.url.to('/tasks/control'), {}).pipe(
      tap((tasks) => tasks.forEach((task) => this.local$.next({ type: 'upsert', task }))),
      map((tasks) => tasks.length),
    );
  }

  remove(id: string): Observable<void> {
    return this.http
      .delete<void>(this.url.to(`/tasks/${id}`))
      .pipe(tap(() => this.local$.next({ type: 'task.deleted', taskId: id })));
  }

  importFromGithub(ref: GithubIssueRef): Observable<Task> {
    return this.post('/tasks/import', ref);
  }

  private post(path: string, body: unknown): Observable<Task> {
    return this.http
      .post<Task>(this.url.to(path), body)
      .pipe(tap((task) => this.local$.next({ type: 'upsert', task })));
  }
}
