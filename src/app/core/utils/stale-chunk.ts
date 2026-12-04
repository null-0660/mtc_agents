const KEY = 'trinity.chunk-reload';

/** После нового деплоя старая вкладка просит файлы, которых уже нет на сервере. */
export function isStaleChunkError(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message ?? err);
  return /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(msg);
}

/** Один раз перезагрузить страницу, чтобы получить свежую версию сайта. */
export function reloadOnStaleChunk(err: unknown): boolean {
  if (!isStaleChunkError(err)) return false;
  const last = Number(sessionStorage.getItem(KEY) ?? 0);
  if (Date.now() - last < 10_000) return false; // не зацикливаемся
  sessionStorage.setItem(KEY, String(Date.now()));
  location.reload();
  return true;
}
