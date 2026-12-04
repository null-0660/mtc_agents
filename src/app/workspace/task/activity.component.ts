import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Task } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

interface Entry {
  id: string;
  at: string;
  who: string;
  human: boolean;
  text: string;
  quote?: string;
}

/** Комментарии и события задачи — каждое подписано автором и временем. */
@Component({
  selector: 'app-activity',
  imports: [StampPipe, AgentNamePipe],
  template: `
    <ul class="list">
      @for (e of entries(); track e.id) {
        <li [class.human]="e.human">
          <div class="row">
            <b>{{ e.human ? e.who : (e.who | agentName) }}</b>
            <time>{{ e.at | stamp }}</time>
          </div>
          <p class="text">{{ e.text }}</p>
          @if (e.quote) {
            <blockquote>{{ e.quote }}</blockquote>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      padding: var(--sp-2) 0 var(--sp-2) var(--sp-3);
      border-left: 2px solid var(--color-border);
    }
    li.human {
      border-left-color: var(--color-accent);
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-2);
      font-size: var(--fs-sm);
    }
    b {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
    }
    time {
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
    }
    .text {
      font-size: var(--fs-sm);
    }
    blockquote {
      margin: var(--sp-1) 0 0;
      padding: var(--sp-2) var(--sp-3);
      border-radius: var(--r-sm);
      background: var(--color-surface-soft);
      font-size: var(--fs-sm);
      white-space: pre-line;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityComponent {
  readonly task = input.required<Task>();

  protected readonly entries = computed<Entry[]>(() => {
    const t = this.task();
    const events: Entry[] = t.events
      .filter((e) => e.type !== 'comment' && e.type !== 'accepted' && e.type !== 'rework')
      .map((e) => ({ id: e.id, at: e.at, who: e.actor, human: e.actorKind === 'human', text: e.text }));
    const comments: Entry[] = t.comments.map((c) => ({
      id: c.id,
      at: c.created.at,
      who: c.created.by.name,
      human: true,
      text: c.kind === 'accept' ? '✓ Принял результат' : c.kind === 'rework' ? '↺ Вернул на доработку' : 'Комментарий',
      quote: c.text,
    }));
    return [...events, ...comments].sort((a, b) => b.at.localeCompare(a.at));
  });
}
