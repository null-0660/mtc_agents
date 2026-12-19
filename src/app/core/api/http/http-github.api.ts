import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { GithubIssue, GithubRepo } from '../../models';
import { GithubApi } from '../github.api';
import { silent } from './api-error';
import { ApiUrl } from './api-url';

type RawLabel = string | { name?: string };
type RawIssue = Omit<GithubIssue, 'labels'> & { labels?: RawLabel[] };

@Injectable()
export class HttpGithubApi extends GithubApi {
  readonly available = true;
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  repos(): Observable<GithubRepo[]> {
    return this.http.get<GithubRepo[]>(this.url.to('/github/repos'), silent());
  }

  branches(repo: string): Observable<string[]> {
    return this.http.get<string[]>(this.url.to('/github/branches'), { ...silent(), params: { repo } });
  }

  issues(repo?: string): Observable<GithubIssue[]> {
    const params: Record<string, string> = repo ? { repo } : {};
    return this.http
      .get<RawIssue[]>(this.url.to('/github/issues'), { ...silent(), params })
      .pipe(map((list) => list.map((i) => ({ ...i, labels: (i.labels ?? []).map(labelName).filter(Boolean) }))));
  }
}

/** Метки могут прийти строками или объектами GitHub ({ name, color }). */
function labelName(l: RawLabel): string {
  return typeof l === 'string' ? l : (l?.name ?? '');
}
