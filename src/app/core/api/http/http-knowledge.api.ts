import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, shareReplay, throwError } from 'rxjs';
import { KnowledgeArticle } from '../../models';
import { KnowledgeApi } from '../knowledge.api';
import { ApiUrl } from './api-url';

/** Бэкенд отдаёт статью исходным markdown одной строкой — приводим к строкам, как в модели. */
type WireArticle = Omit<KnowledgeArticle, 'body'> & { body: string | string[] };

const LINE_BREAK = /\r?\n/;

/** Заголовок статьи показывается отдельно — из текста убираем первый `# …`, как в локальном режиме. */
const toArticle = (a: WireArticle): KnowledgeArticle => {
  const lines = typeof a.body === 'string' ? a.body.split(LINE_BREAK) : a.body;
  const titleAt = lines.findIndex((l) => /^#\s+/.test(l));
  const body = titleAt >= 0 ? [...lines.slice(0, titleAt), ...lines.slice(titleAt + 1)] : lines;
  return { ...a, body };
};

@Injectable()
export class HttpKnowledgeApi extends KnowledgeApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);
  private readonly list$ = this.http.get<WireArticle[]>(this.url.to('/knowledge')).pipe(
    map((list) => list.map(toArticle)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  list(): Observable<KnowledgeArticle[]> {
    return this.list$;
  }

  get(slug: string): Observable<KnowledgeArticle | undefined> {
    return this.http.get<WireArticle>(this.url.to(`/knowledge/${encodeURIComponent(slug)}`)).pipe(
      map(toArticle),
      catchError((e: HttpErrorResponse) => (e.status === 404 ? of(undefined) : throwError(() => e))),
    );
  }
}
