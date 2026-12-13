import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AgentId } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { StampPipe } from '../../shared/pipes';

/** Реплика агента в чате (ответ Orchestrator на вопрос, комментарий агента). typing — «печатает…». */
@Component({
  selector: 'app-agent-note',
  imports: [StampPipe],
  template: `
    <div class="head">
      <span class="who">{{ profile().name }}</span>
      @if (at(); as a) {
        <time class="time">{{ a | stamp }}</time>
      }
    </div>
    @if (typing()) {
      <p class="text">
        Думает
        <span class="typing" aria-label="Orchestrator печатает"><i></i><i></i><i></i></span>
      </p>
    } @else {
      <p class="text note">{{ text() }}</p>
    }
  `,
  styleUrl: './step-message.component.scss',
  styles: `
    .note {
      white-space: pre-line;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--stripe]': '"var(" + stripeVar() + ")"' },
})
export class AgentNoteComponent {
  readonly agent = input<AgentId>('orchestrator');
  readonly text = input('');
  readonly at = input<string | null>(null);
  readonly typing = input(false);

  protected readonly profile = computed(() => AGENT_PROFILES[this.agent()]);
  protected readonly stripeVar = computed(() =>
    this.agent() === 'analyst' ? '--agent-analyst-ink' : this.profile().colorVar,
  );
}
