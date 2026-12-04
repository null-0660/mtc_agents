import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, shareReplay, switchMap, timer } from 'rxjs';
import { AgentStatus, DashboardMetrics } from '../../models';
import { AgentApi } from '../agent.api';
import { ApiUrl } from './api-url';

/** Как часто обновлять статусы агентов и метрики. */
const REFRESH_MS = 10_000;

@Injectable()
export class HttpAgentApi extends AgentApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  private readonly statuses$ = this.poll<AgentStatus[]>('/agents');
  private readonly metrics$ = this.poll<DashboardMetrics>('/metrics');

  statuses(): Observable<AgentStatus[]> {
    return this.statuses$;
  }

  metrics(): Observable<DashboardMetrics> {
    return this.metrics$;
  }

  private poll<T>(path: string): Observable<T> {
    return timer(0, REFRESH_MS).pipe(
      switchMap(() => this.http.get<T>(this.url.to(path))),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }
}
