import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';
import { StartService } from '../services/start.service';

/** Без имени в /workspace не пускаем — отправляем на главную с открытой модалкой «Как вас зовут?». */
export const sessionGuard: CanActivateFn = (_route, state) => {
  if (inject(SessionService).hasSession()) return true;
  inject(StartService).open(state.url);
  return inject(Router).createUrlTree(['/']);
};
