import { Injectable, computed, effect, signal } from '@angular/core';

const STORAGE_KEY = 'trinity.sidebar';
/** Границы ширины совпадают с токенами --sidebar-w (по умолчанию) и комментарием к ним в _tokens.scss. */
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 400;
export const SIDEBAR_DEFAULT = 200;
/** Если при перетаскивании ширина стала меньше этого порога — сайдбар сворачивается до иконок. */
const COLLAPSE_AT = 140;

interface Stored {
  collapsed: boolean;
  width: number;
}

/** Раскладка сайдбара рабочего пространства: свёрнут ли он и какой ширины. Запоминается в браузере. */
@Injectable({ providedIn: 'root' })
export class SidebarLayoutService {
  readonly collapsed = signal(false);
  readonly width = signal(SIDEBAR_DEFAULT);
  /** Идёт перетаскивание — анимацию ширины на это время отключаем. */
  readonly resizing = signal(false);

  /** Значение для grid-template-columns: свёрнутый — по токену, иначе выбранная ширина. */
  readonly column = computed(() => (this.collapsed() ? 'var(--sidebar-w-collapsed)' : `${this.width()}px`));

  constructor() {
    const saved = read();
    if (saved) {
      this.collapsed.set(saved.collapsed);
      this.width.set(clamp(saved.width));
    }
    effect(() => {
      const value: Stored = { collapsed: this.collapsed(), width: this.width() };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      } catch {
        /* приватный режим браузера — просто не запоминаем */
      }
    });
  }

  toggle(): void {
    this.collapsed.update((v) => !v);
  }

  /** Ширина из перетаскивания: меньше порога — свернуть, иначе развернуть и ограничить рамками. */
  resizeTo(px: number): void {
    if (px < COLLAPSE_AT) {
      this.collapsed.set(true);
      return;
    }
    this.collapsed.set(false);
    this.width.set(clamp(px));
  }

  /** Шаг с клавиатуры (стрелки на разделителе). */
  nudge(delta: number): void {
    if (this.collapsed()) {
      if (delta > 0) this.collapsed.set(false);
      return;
    }
    this.resizeTo(this.width() + delta);
  }

  reset(): void {
    this.collapsed.set(false);
    this.width.set(SIDEBAR_DEFAULT);
  }
}

function clamp(px: number): number {
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, px)));
}

function read(): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (raw && typeof raw.collapsed === 'boolean' && typeof raw.width === 'number') return raw;
  } catch {
    /* битое значение — используем значения по умолчанию */
  }
  return null;
}
