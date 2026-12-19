import { Observable } from 'rxjs';
import { LlmSettingsInput, LlmTestResult, Settings } from '../models';

/** Настройки аккаунта: тариф, модель ИИ, GitHub. */
export abstract class SettingsApi {
  /** false — GitHub недоступен (локальный режим без бэкенда). */
  abstract readonly githubAvailable: boolean;
  abstract get(): Observable<Settings>;
  abstract updateLlm(input: LlmSettingsInput): Observable<Settings>;
  abstract testLlm(): Observable<LlmTestResult>;
  abstract connectGithub(token: string, repo?: string): Observable<Settings>;
  abstract disconnectGithub(): Observable<Settings>;
  /** Выбрать репозиторий по умолчанию (токен уже сохранён). */
  abstract setGithubRepo(repo: string, branch?: string | null): Observable<Settings>;
}
