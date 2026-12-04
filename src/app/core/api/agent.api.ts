import { Observable } from 'rxjs';
import { AgentStatus, DashboardMetrics } from '../models';

export abstract class AgentApi {
  /** Orchestrator + 3 агента со статусом и успешностью. */
  abstract statuses(): Observable<AgentStatus[]>;
  abstract metrics(): Observable<DashboardMetrics>;
}
