import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { SessionService } from '../../services/session.service';
import { ToastService } from '../../services/toast.service';
import { ApiUrl } from './api-url';

/** Кто выполняет действие: id и имя из сессии (имя закодировано — в заголовках только ASCII). */
export const authorInterceptor: HttpInterceptorFn = (req, next) => {
  const user = inject(SessionService).user();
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

/** Ошибки API — коротким уведомлением; поток ошибки идёт дальше. */
export const apiErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  return next(req).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status !== 404) {
        toast.show(e.status === 0 ? 'Сервер недоступен' : `Ошибка сервера (${e.status})`, 'error');
      }
      return throwError(() => e);
    }),
  );
};
