import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { KnowledgeArticle } from '../models';
import { KNOWLEDGE_ARTICLES } from '../data/knowledge.data';
import { KnowledgeApi } from './knowledge.api';

@Injectable()
export class LocalKnowledgeApi extends KnowledgeApi {
  list(): Observable<KnowledgeArticle[]> {
    return of(KNOWLEDGE_ARTICLES);
  }

  get(slug: string): Observable<KnowledgeArticle | undefined> {
    return of(KNOWLEDGE_ARTICLES.find((a) => a.slug === slug));
  }
}
