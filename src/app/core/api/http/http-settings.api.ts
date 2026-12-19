import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { LlmSettingsInput, LlmTestResult, Settings } from '../../models';
import { SettingsApi } from '../settings.api';
import { silent } from './api-error';
import { ApiUrl } from './api-url';

@Injectable()
export class HttpSettingsApi extends SettingsApi {
  readonly githubAvailable = true;
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  get(): Observable<Settings> {
    return this.http.get<Settings>(this.url.to('/settings'));
  }

  updateLlm(input: LlmSettingsInput): Observable<Settings> {
    return this.http.put<Settings>(this.url.to('/settings/llm'), input, silent());
  }

  testLlm(): Observable<LlmTestResult> {
    return this.http.post<LlmTestResult>(this.url.to('/settings/llm/test'), {}, silent());
  }

  connectGithub(token: string, repo?: string): Observable<Settings> {
    return this.http.put<Settings>(this.url.to('/settings/github'), { token, repo }, silent());
  }

  disconnectGithub(): Observable<Settings> {
    return this.http.delete<Settings>(this.url.to('/settings/github'), silent());
  }

  /**
   * В API.md выбор репозитория — тот же PUT /settings/github, а токен обязателен.
   * Отправляем repo без токена: бэкенд должен оставить сохранённый токен.
   */
  setGithubRepo(repo: string, branch?: string | null): Observable<Settings> {
    return this.http.put<Settings>(this.url.to('/settings/github'), { repo: repo || null, branch: branch || null }, silent());
  }
}
