import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, of, shareReplay, throwError } from 'rxjs';
import { KnowledgeArticle } from '../../models';
import { KnowledgeApi } from '../knowledge.api';
import { ApiUrl } from './api-url';

@Injectable()
export class HttpKnowledgeApi extends KnowledgeApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);
  private readonly list$ = this.http
    .get<KnowledgeArticle[]>(this.url.to('/knowledge'))
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  list(): Observable<KnowledgeArticle[]> {
    return this.list$;
  }

  get(slug: string): Observable<KnowledgeArticle | undefined> {
    return this.http.get<KnowledgeArticle>(this.url.to(`/knowledge/${encodeURIComponent(slug)}`)).pipe(
      catchError((e: HttpErrorResponse) => (e.status === 404 ? of(undefined) : throwError(() => e))),
    );
  }
}
