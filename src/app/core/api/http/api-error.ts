import { HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';

/** Запрос, ошибку которого компонент показывает сам (форма входа, настройки) — без общего уведомления. */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

export const silent = (): { context: HttpContext } => ({ context: new HttpContext().set(SILENT_ERRORS, true) });

/** Текст ошибки для человека: `detail` бэкенда, иначе общая фраза. */
export function apiErrorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Сервер недоступен';
    const detail = (e.error as { detail?: unknown } | null)?.detail;
    if (typeof detail === 'string' && detail) return detail;
    // FastAPI 422: [{ loc, msg }]
    if (Array.isArray(detail) && detail.length) {
      return detail.map((d: { msg?: string }) => d?.msg ?? '').filter(Boolean).join('; ') || `Ошибка сервера (${e.status})`;
    }
    return `Ошибка сервера (${e.status})`;
  }
  if (e instanceof Error && e.message) return e.message;
  return 'Что-то пошло не так';
}

/** 402 / 429 — закончился лимит запусков агентов. */
export function isQuotaError(e: unknown): boolean {
  return e instanceof HttpErrorResponse && (e.status === 402 || e.status === 429);
}
