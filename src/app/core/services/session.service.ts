import { computed, effect, Injectable, signal } from '@angular/core';
import { MergeResult, Session, Task } from '../models';
import { createSeedTasks } from '../data/seed-tasks';
import { initialsOf, uid } from '../utils/id';

const STORAGE_KEY = 'trinity.session.v1';

/**
 * Сессия без сервера: имя пользователя + задачи, всё в localStorage.
 * Сохранить → JSON-файл, Загрузить → заменить задачи, Объединить → слить по ID (побеждает более свежая версия).
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly state = signal<Session | null>(readStorage());

  readonly session = this.state.asReadonly();
  readonly hasSession = computed(() => this.state() !== null);
  readonly user = computed(() => this.state()?.user ?? null);
  readonly tasks = computed(() => this.state()?.tasks ?? []);

  constructor() {
    effect(() => writeStorage(this.state()));
    // Синхронизация между вкладками.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY) this.state.set(readStorage());
      });
    }
  }

  /** «Попробовать» → «Как вас зовут?» → новая сессия со стартовыми задачами. */
  start(name: string): Session {
    const clean = name.trim().slice(0, 40);
    const now = new Date().toISOString();
    const session: Session = {
      version: 1,
      id: uid('s_'),
      user: { id: uid('u_'), name: clean, initials: initialsOf(clean) },
      createdAt: now,
      updatedAt: now,
      tasks: createSeedTasks(),
    };
    this.state.set(session);
    return session;
  }

  rename(name: string): void {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    this.patch((s) => ({ ...s, user: { ...s.user, name: clean, initials: initialsOf(clean) } }));
  }

  end(): void {
    this.state.set(null);
  }

  updateTasks(fn: (tasks: Task[]) => Task[]): void {
    this.patch((s) => ({ ...s, tasks: fn(s.tasks) }));
  }

  /** Обновить одну задачу; updatedAt проставляется автоматически. */
  updateTask(id: string, fn: (task: Task) => Task): Task | undefined {
    let result: Task | undefined;
    this.updateTasks((tasks) =>
      tasks.map((t) => {
        if (t.id !== id) return t;
        result = { ...fn(t), updatedAt: new Date().toISOString() };
        return result;
      }),
    );
    return result;
  }

  // ---------- Файлы ----------

  /** «Сохранить сессию» — скачать JSON. */
  download(): void {
    const s = this.state();
    if (!s) return;
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `trinity-session-${date}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** «Загрузить сессию» — задачи из файла заменяют текущие, имя пользователя остаётся вашим. */
  async load(file: File): Promise<number> {
    const incoming = parseSession(await file.text());
    const current = this.state();
    this.state.set({
      ...incoming,
      user: current?.user ?? incoming.user,
      updatedAt: new Date().toISOString(),
    });
    return incoming.tasks.length;
  }

  /** «Объединить с файлом» — слияние по ID, при конфликте остаётся более свежая версия (updatedAt). */
  async merge(file: File): Promise<MergeResult> {
    const incoming = parseSession(await file.text());
    const result: MergeResult = { added: 0, updated: 0, kept: 0 };
    this.updateTasks((tasks) => {
      const byId = new Map(tasks.map((t) => [t.id, t]));
      for (const t of incoming.tasks) {
        const mine = byId.get(t.id);
        if (!mine) {
          byId.set(t.id, t);
          result.added++;
        } else if (Date.parse(t.updatedAt) > Date.parse(mine.updatedAt)) {
          byId.set(t.id, t);
          result.updated++;
        } else {
          result.kept++;
        }
      }
      return [...byId.values()];
    });
    return result;
  }

  private patch(fn: (s: Session) => Session): void {
    const s = this.state();
    if (!s) return;
    this.state.set({ ...fn(s), updatedAt: new Date().toISOString() });
  }
}

function readStorage(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseSession(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(s: Session | null): void {
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* приватный режим / переполнение — работаем в памяти */
  }
}

/** Проверка файла сессии. Бросает Error с понятным текстом. */
export function parseSession(raw: string): Session {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('Файл не похож на JSON.');
  }
  const s = data as Partial<Session>;
  if (!s || s.version !== 1 || !Array.isArray(s.tasks) || !s.user?.name) {
    throw new Error('Это не файл сессии TRINITY (нет version: 1, user или tasks).');
  }
  for (const t of s.tasks) {
    if (typeof t?.id !== 'string' || typeof t?.title !== 'string' || typeof t?.updatedAt !== 'string') {
      throw new Error('В файле есть задачи без id, title или updatedAt.');
    }
  }
  return s as Session;
}
