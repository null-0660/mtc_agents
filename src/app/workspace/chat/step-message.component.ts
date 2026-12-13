import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AgentStep } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { StampPipe } from '../../shared/pipes';

/** Сообщение агента в чате: полоска цвета агента, имя, время, текст, «✓ …». */
@Component({
  selector: 'app-step-message',
  imports: [StampPipe],
  template: `
    <div class="head">
      <span class="who">{{ profile().name }}</span>
      <time class="time">{{ step().startedAt | stamp }}</time>
    </div>
    @if (step().state === 'running') {
      <p class="text">
        {{ step().title }}{{ extra() ? ' · ' + extra() : '' }}
        <span class="typing" aria-label="агент работает"><i></i><i></i><i></i></span>
      </p>
    } @else {
      <p class="text">{{ step().detail }}</p>
      <p class="done" [class.done--error]="step().state === 'error'">
        {{ step().state === 'error' ? '⚠' : '✓' }} {{ step().title }}
      </p>
    }
  `,
  styleUrl: './step-message.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--stripe]': '"var(" + stripeVar() + ")"',
    '[class.is-running]': 'step().state === "running"',
  },
})
export class StepMessageComponent {
  readonly step = input.required<AgentStep>();
  /** Доп. прогресс (например «тесты 3/6»). */
  readonly extra = input<string>('');

  protected readonly profile = computed(() => AGENT_PROFILES[this.step().agent]);
  /** У Analyst цвет почти белый — для полоски берём «чернильный» вариант. */
  protected readonly stripeVar = computed(() => {
    if (this.step().state === 'error') return '--c-danger';
    return this.step().agent === 'analyst' ? '--agent-analyst-ink' : this.profile().colorVar;
  });
}
