import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Task } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

/** Карточка результата в чате: итог, артефакты, тесты, коммит, «Принять» / «Вернуть». */
@Component({
  selector: 'app-result-card',
  imports: [RouterLink, StampPipe, AgentNamePipe],
  templateUrl: './result-card.component.html',
  styleUrl: './result-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultCardComponent {
  readonly task = input.required<Task>();
  readonly accept = output<void>();

  protected readonly passed = computed(() => this.task().tests.filter((t) => t.passed).length);
  protected readonly finishedAt = computed(() => this.task().steps.at(-1)?.finishedAt);
}
