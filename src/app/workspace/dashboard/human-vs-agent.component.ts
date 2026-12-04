import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatMinutes } from '../../core/utils/format';

/** «Человек vs агент»: среднее время на задачу и во сколько раз быстрее. */
@Component({
  selector: 'app-human-vs-agent',
  template: `
    <h3 class="card__title">Человек vs агент</h3>
    <p class="card__subtitle">Среднее время на задачу (оценка команды vs факт агента)</p>
    <div class="bars">
      <div class="bar">
        <span class="bar__label">Человек</span>
        <span class="bar__track"><span class="bar__fill bar__fill--human" [style.width.%]="100"></span></span>
        <span class="bar__value">{{ fmt(humanMin()) }}</span>
      </div>
      <div class="bar">
        <span class="bar__label">Агент</span>
        <span class="bar__track"><span class="bar__fill bar__fill--agent" [style.width.%]="agentPct()"></span></span>
        <span class="bar__value">{{ fmt(agentMin()) }}</span>
      </div>
    </div>
    <p class="speedup">
      <b>×{{ speedup() }}</b> быстрее · человек тратит время только на проверку
    </p>
  `,
  styles: `
    :host {
      display: block;
    }
    .bars {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      margin-top: var(--sp-4);
    }
    .bar {
      display: grid;
      grid-template-columns: 64px 1fr 76px;
      align-items: center;
      gap: var(--sp-2);
      font-size: var(--fs-xs);
    }
    .bar__track {
      height: 10px;
      border-radius: var(--r-pill);
      background: var(--color-surface-soft);
      overflow: hidden;
    }
    .bar__fill {
      display: block;
      height: 100%;
      border-radius: inherit;
      transition: width var(--dur-slow) var(--ease-out);
    }
    .bar__fill--human {
      background: var(--chart-2);
    }
    .bar__fill--agent {
      background: var(--color-primary);
    }
    .bar__value {
      color: var(--color-text-strong);
      text-align: right;
    }
    .speedup {
      margin-top: var(--sp-4);
      font-size: var(--fs-sm);
    }
    .speedup b {
      color: var(--color-text-strong);
      font-size: var(--fs-xl);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HumanVsAgentComponent {
  readonly agentMin = input.required<number>();
  readonly humanMin = input.required<number>();

  protected readonly fmt = formatMinutes;
  protected readonly agentPct = computed(() => (this.humanMin() ? Math.max(3, (this.agentMin() / this.humanMin()) * 100) : 0));
  protected readonly speedup = computed(() => (this.agentMin() ? Math.round(this.humanMin() / this.agentMin()) : 0));
}
