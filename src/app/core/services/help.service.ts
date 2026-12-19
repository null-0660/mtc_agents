import { Injectable, signal } from '@angular/core';

/** Окно «Помощь и поддержка»: открывается из сайдбара, рисуется на уровне всего рабочего пространства. */
@Injectable({ providedIn: 'root' })
export class HelpService {
  readonly open = signal(false);
}
