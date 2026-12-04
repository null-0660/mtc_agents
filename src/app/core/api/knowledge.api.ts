import { Observable } from 'rxjs';
import { KnowledgeArticle } from '../models';

export abstract class KnowledgeApi {
  abstract list(): Observable<KnowledgeArticle[]>;
  abstract get(slug: string): Observable<KnowledgeArticle | undefined>;
}
