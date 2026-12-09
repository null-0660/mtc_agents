import { Observable } from 'rxjs';
import { GithubIssue, GithubRepo } from '../models';

/** Репозитории и Issues подключённого GitHub-аккаунта. Импорт задачи — TaskApi.importFromGithub. */
export abstract class GithubApi {
  abstract readonly available: boolean;
  abstract repos(): Observable<GithubRepo[]>;
  /** Без repo — репозиторий из настроек, иначе командный. */
  abstract issues(repo?: string): Observable<GithubIssue[]>;
}
