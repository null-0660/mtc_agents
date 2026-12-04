import { Pipe, PipeTransform } from '@angular/core';
import { AgentId, TASK_STATUS_LABEL, TaskStatus } from '../core/models';
import { AGENT_PROFILES } from '../core/data/agents.data';
import { formatMinutes, formatPercent, formatStamp } from '../core/utils/format';

@Pipe({ name: 'stamp' })
export class StampPipe implements PipeTransform {
  transform(iso: string | null | undefined): string {
    return formatStamp(iso);
  }
}

@Pipe({ name: 'minutes' })
export class MinutesPipe implements PipeTransform {
  transform(min: number | null | undefined): string {
    return formatMinutes(min);
  }
}

@Pipe({ name: 'percent' })
export class PercentPipe implements PipeTransform {
  transform(x: number): string {
    return formatPercent(x);
  }
}

@Pipe({ name: 'agentName' })
export class AgentNamePipe implements PipeTransform {
  transform(id: string | null | undefined): string {
    return id && id in AGENT_PROFILES ? AGENT_PROFILES[id as AgentId].name : (id ?? '');
  }
}

@Pipe({ name: 'statusLabel' })
export class StatusLabelPipe implements PipeTransform {
  transform(s: TaskStatus): string {
    return TASK_STATUS_LABEL[s];
  }
}
