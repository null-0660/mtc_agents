const ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Случайная строка из безопасного алфавита (без I/O). */
export function randomId(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** ID задачи: TRI-7K3F9Q. Стартовые задачи имеют фиксированные TRI-001…TRI-015. */
export function newTaskId(): string {
  return `TRI-${randomId(6)}`;
}

export function uid(prefix = ''): string {
  return `${prefix}${randomId(10).toLowerCase()}`;
}

/** Детерминированный «git sha» из строки — чтобы ссылки выглядели правдоподобно и не прыгали. */
export function fakeSha(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 + c, 2246822519);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 7);
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
