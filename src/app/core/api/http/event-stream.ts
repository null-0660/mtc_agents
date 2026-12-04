import { Observable } from 'rxjs';

/**
 * Server-Sent Events как Observable: каждое сообщение — JSON.
 * Браузер сам переподключается при обрыве; при отписке соединение закрывается.
 */
export function eventStream<T>(url: string): Observable<T> {
  return new Observable<T>((sub) => {
    if (typeof EventSource === 'undefined') {
      sub.complete();
      return;
    }
    const source = new EventSource(url, { withCredentials: true });
    source.onmessage = (e: MessageEvent<string>) => {
      try {
        sub.next(JSON.parse(e.data) as T);
      } catch {
        // пропускаем некорректное сообщение
      }
    };
    return () => source.close();
  });
}
