import { effect, Injectable, signal } from '@angular/core';

export type ViewMode = 'visual' | 'simple';
const KEY = 'trinity.viewMode';

/**
 * Режим интерфейса: «Визуальный» — 3D-команда агентов и анимации, «Простой» — только рабочие блоки,
 * без 3D и анимаций (быстрее и спокойнее). Хранится в этом браузере; на <html data-view="…">.
 */
@Injectable({ providedIn: 'root' })
export class ViewModeService {
  readonly mode = signal<ViewMode>(read());

  constructor() {
    effect(() => {
      const m = this.mode();
      document.documentElement.dataset['view'] = m;
      try {
        localStorage.setItem(KEY, m);
      } catch {
        /* хранилище недоступно — режим до перезагрузки */
      }
    });
  }

  toggle(): void {
    this.mode.update((m) => (m === 'visual' ? 'simple' : 'visual'));
  }
}

function read(): ViewMode {
  try {
    return localStorage.getItem(KEY) === 'simple' ? 'simple' : 'visual';
  } catch {
    return 'visual';
  }
}
