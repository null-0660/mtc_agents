import { Injectable, signal } from '@angular/core';

const KEY = 'trinity.hiddenChats';

/** Чаты, скрытые из «Недавних чатов» (сами задачи не удаляются). Хранится в этом браузере. */
@Injectable({ providedIn: 'root' })
export class HiddenChatsService {
  readonly ids = signal<ReadonlySet<string>>(read());

  hide(id: string): void {
    this.ids.update((s) => new Set([...s, id]));
    write(this.ids());
  }

  show(id: string): void {
    this.ids.update((s) => new Set([...s].filter((x) => x !== id)));
    write(this.ids());
  }
}

function read(): ReadonlySet<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function write(ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids]));
  } catch {
    /* хранилище недоступно — скрытие действует до перезагрузки */
  }
}
