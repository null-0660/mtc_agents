import { Observable } from 'rxjs';
import { NewTaskInput, Task } from '../models';

/**
 * Контракт работы с задачами. Компоненты знают только его.
 * Реализации: LocalTaskApi (в браузере) и HttpTaskApi (REST + SSE),
 * выбираются по config.json, см. docs/INTEGRATION.md.
 */
/** Какой Issue импортировать: без repo — репозиторий из настроек. */
export interface GithubIssueRef {
  repo?: string;
  number: number;
}

/** Ответ Orchestrator на сообщение в новом чате: задача для агента или ответ на вопрос. */
export type OrchestratorReply = { kind: 'task' } | { kind: 'chat'; reply: string };

export abstract class TaskApi {
  /** Живой список задач (эмитит при каждом изменении). */
  abstract list(): Observable<Task[]>;
  /** Живая задача (шаги агента приходят «в реальном времени»). */
  abstract get(id: string): Observable<Task | undefined>;
  abstract create(input: NewTaskInput): Observable<Task>;
  /** Запустить агента для задачи в статусе «Новая». */
  abstract run(id: string): Observable<Task>;
  abstract accept(id: string, comment?: string): Observable<Task>;
  abstract requestRework(id: string, comment: string): Observable<Task>;
  abstract addComment(id: string, text: string): Observable<Task>;
  /** Сообщение в новом чате: задача (создайте её через create) или вопрос — тогда Orchestrator отвечает сам. */
  abstract ask(text: string, forceChat?: boolean): Observable<OrchestratorReply>;
  /** Удалить чат с задачей (Issue в GitHub не трогается). */
  abstract remove(id: string): Observable<void>;
  /** Загрузить 15 контрольных задач команды (уже загруженные не повторяются). Возвращает, сколько добавлено. */
  abstract loadControlSet(): Observable<number>;
  /** Создать задачу из GitHub Issue (только с бэкендом). */
  abstract importFromGithub(ref: GithubIssueRef): Observable<Task>;
}
