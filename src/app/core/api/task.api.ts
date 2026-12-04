import { Observable } from 'rxjs';
import { NewTaskInput, Task } from '../models';

/**
 * Контракт работы с задачами. Компоненты знают только его.
 * Сейчас — LocalTaskApi (localStorage + симуляция агентов),
 * потом — HttpTaskApi (REST + SSE/WebSocket для live-шагов), см. docs/NEXT.md.
 */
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
}
