import { InjectionToken } from '@angular/core';

/** local — данные и агенты в браузере; http — REST API бэкенда. */
export type ApiMode = 'local' | 'http';

export interface AppConfig {
  api: ApiMode;
  /** База REST API, например /api/v1 или https://api.example.com/v1. */
  apiUrl: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = { api: 'local', apiUrl: '/api/v1' };

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  factory: () => DEFAULT_APP_CONFIG,
});

/**
 * Читает config.json рядом с index.html (в Docker его пишет entrypoint из переменных окружения).
 * Если файла нет или он битый — локальный режим.
 */
export async function loadAppConfig(): Promise<AppConfig> {
  try {
    const res = await fetch(new URL('config.json', document.baseURI), { cache: 'no-store' });
    if (!res.ok) return DEFAULT_APP_CONFIG;
    return normalize(await res.json());
  } catch {
    return DEFAULT_APP_CONFIG;
  }
}

function normalize(raw: Partial<AppConfig> | null): AppConfig {
  const api: ApiMode = raw?.api === 'http' ? 'http' : 'local';
  const apiUrl = (typeof raw?.apiUrl === 'string' && raw.apiUrl.trim()) || DEFAULT_APP_CONFIG.apiUrl;
  return { api, apiUrl: apiUrl.replace(/\/+$/, '') };
}
