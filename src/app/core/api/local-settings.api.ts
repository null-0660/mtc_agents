import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { LlmSettingsInput, LlmTestResult, Settings } from '../models';
import { SettingsApi } from './settings.api';

const STORAGE_KEY = 'trinity.settings.v1';

const DEFAULT_SETTINGS: Settings = {
  llm: { mode: 'server', baseUrl: null, model: '', hasKey: false },
  github: { connected: false, login: null, repo: null },
  plan: { name: 'free', runsUsedToday: 0, runsLimit: null },
};

/**
 * Локальный режим: настройки модели хранятся в localStorage (ключ — нет, только признак hasKey).
 * Агенты работают в браузере по сценариям, поэтому ни ключ, ни GitHub здесь не используются.
 */
@Injectable()
export class LocalSettingsApi extends SettingsApi {
  readonly githubAvailable = false;

  get(): Observable<Settings> {
    return of(read());
  }

  updateLlm(input: LlmSettingsInput): Observable<Settings> {
    const prev = read();
    const own = input.mode === 'own';
    const next: Settings = {
      ...prev,
      llm: {
        mode: input.mode,
        baseUrl: own ? input.baseUrl?.trim() || null : null,
        model: own ? input.model?.trim() ?? '' : '',
        hasKey: own && (Boolean(input.apiKey) || prev.llm.hasKey),
      },
      plan: { ...prev.plan, name: own ? 'own_key' : 'free' },
    };
    write(next);
    return of(next);
  }

  testLlm(): Observable<LlmTestResult> {
    return of({
      ok: false,
      model: read().llm.model,
      message: 'Проверка подключения доступна только при работе с бэкендом.',
    });
  }

  connectGithub(): Observable<Settings> {
    return unavailable();
  }

  disconnectGithub(): Observable<Settings> {
    return unavailable();
  }

  setGithubRepo(): Observable<Settings> {
    return unavailable();
  }
}

function unavailable(): Observable<never> {
  return throwError(() => new Error('GitHub подключается только при работе с бэкендом.'));
}

function read(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, llm: { ...DEFAULT_SETTINGS.llm, ...s.llm }, plan: { ...DEFAULT_SETTINGS.plan, ...s.plan } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function write(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ llm: s.llm, plan: s.plan }));
  } catch {
    /* приватный режим — не сохраняем */
  }
}
