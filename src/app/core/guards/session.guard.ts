import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { StartService } from '../services/start.service';

/**
 * В /workspace только вошедшим.
 * local: без имени — на главную с модалкой «Как вас зовут?»; http: без аккаунта — на /login.
 */
export const sessionGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isHttp) {
    if (auth.signedIn()) return true;
    inject(StartService).open(state.url);
    return router.createUrlTree(['/']);
  }
  return auth
    .ensure()
    .pipe(map((ok) => ok || router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } })));
};

/** /login: в локальном режиме не нужен (вход по имени), вошедших отправляет дальше. */
export const loginGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const returnUrl = safeReturnUrl(route.queryParamMap.get('returnUrl'));
  if (!auth.isHttp) {
    inject(StartService).open(returnUrl);
    return router.createUrlTree(['/']);
  }
  return auth.ensure().pipe(map((ok) => (ok ? router.parseUrl(returnUrl) : true)));
};

/** Только внутренние адреса рабочего пространства — без открытых редиректов. */
export function safeReturnUrl(url: string | null | undefined): string {
  return url && url.startsWith('/workspace') ? url : '/workspace/chat';
}
