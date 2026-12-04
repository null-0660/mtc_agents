import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AgentId } from '../core/models';
import { AGENT_PROFILES } from '../core/data/agents.data';

/** Точка цвета агента + имя. Без агента — «Orchestrator выбирает…». */
@Component({
  selector: 'app-agent-badge',
  template: `
    @if (profile(); as p) {
      <span class="dot" [style.background]="'var(' + p.colorVar + ')'" aria-hidden="true"></span>
      <span class="name">{{ p.name }}</span>
    } @else {
      <span class="dot dot--empty" aria-hidden="true"></span>
      <span class="name muted">Выбирается…</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      font-size: var(--fs-sm);
      color: var(--color-text-strong);
      white-space: nowrap;
    }
    :host(.sm) {
      font-size: var(--fs-xs);
    }
    .dot {
      width: 10px;
      height: 10px;
      flex: none;
      border: 1px solid var(--agent-dot-ring);
      border-radius: var(--r-pill);
    }
    .dot--empty {
      border-style: dashed;
      border-color: var(--color-text-faint);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentBadgeComponent {
  readonly agent = input<AgentId | null>(null);
  protected readonly profile = computed(() => {
    const a = this.agent();
    return a ? AGENT_PROFILES[a] : null;
  });
}
