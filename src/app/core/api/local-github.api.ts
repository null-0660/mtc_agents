import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { GithubIssue, GithubRepo } from '../models';
import { GithubApi } from './github.api';

/** Локальный режим: GitHub недоступен — пустые списки, интерфейс показывает пояснение. */
@Injectable()
export class LocalGithubApi extends GithubApi {
  readonly available = false;

  repos(): Observable<GithubRepo[]> {
    return of([]);
  }

  branches(): Observable<string[]> {
    return of([]);
  }

  issues(): Observable<GithubIssue[]> {
    return of([]);
  }
}
