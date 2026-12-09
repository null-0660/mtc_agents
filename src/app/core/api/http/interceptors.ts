import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { apiErrorMessage, isQuotaError, SILENT_ERRORS } from './api-error';
import { ApiUrl } from './api-url';

/** Cookie сессии (httpOnly) уходит на API, даже если он на другом домене. */
export const credentialsInterceptor: HttpInterceptorFn = (req, next) =>
  inject(ApiUrl).isApi(req.url) ? next(req.clone({ withCredentials: true })) : next(req);

/** Кто выполняет действие: id и имя (имя закодировано — в заголовках только ASCII). */
export const authorInterceptor: HttpInterceptorFn = (req, next) => {
  const user = inject(AuthService).author();
  if (!user || !inject(ApiUrl).isApi(req.url)) return next(req);
  return next(
    req.clone({
      setHeaders: {
        'X-Trinity-Author-Id': user.id,
        'X-Trinity-Author-Name': encodeURIComponent(user.name),
      },
    }),
  );
};

/**
 * Ошибки API:
 * 401 — сессия закончилась → на /login с возвратом;
 * 402/429 — лимит запусков → уведомление с подсказкой;
 * остальное — уведомление с `detail` бэкенда (кроме «тихих» запросов и 404).
 */
export const apiErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  const auth = inject(AuthService);
  const router = inject(Router);
  const isApi = inject(ApiUrl).isApi(req.url);
  return next(req).pipe(
    catchError((e: HttpErrorResponse) => {
      if (isApi && e.status === 401 && !req.url.includes('/auth/')) {
        auth.clear();
        const url = router.url;
        if (!url.startsWith('/login')) {
          void router.navigate(['/login'], { queryParams: { returnUrl: url.startsWith('/workspace') ? url : null } });
        }
      } else if (isQuotaError(e)) {
        toast.show(`${apiErrorMessage(e)} Подключите свой ключ в «Настройках».`, 'error', 7000);
      } else if (e.status !== 404 && !req.context.get(SILENT_ERRORS)) {
        toast.show(apiErrorMessage(e), 'error');
      }
      return throwError(() => e);
    }),
  );
};
