import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AgentStep } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

/** Таймлайн шагов: читает задачу → база знаний → план → код → тесты → GitHub → отчёт → готово. */
@Component({
  selector: 'app-steps-timeline',
  imports: [AgentNamePipe, StampPipe],
  template: `
    <ol class="list">
      @for (s of steps(); track s.id) {
        <li class="step" [class]="'step step--' + s.state">
          <span class="mark" aria-hidden="true">
            @switch (s.state) {
              @case ('done') { ✓ }
              @case ('running') { ● }
              @case ('error') { ✕ }
              @default { ○ }
            }
          </span>
          <div class="body">
            <p class="title">{{ s.title }} <span class="who">· {{ s.agent | agentName }}</span></p>
            @if (s.state === 'done') {
              <p class="detail">{{ s.detail }}</p>
            } @else if (s.state === 'running') {
              <p class="detail">Выполняется…</p>
            }
            @if (s.log) {
              <details class="log">
                <summary>Лог</summary>
                <pre>{{ s.log }}</pre>
              </details>
            }
          </div>
          <time class="time">{{ s.finishedAt ?? s.startedAt | stamp }}</time>
        </li>
      } @empty {
        <li class="empty">Агент ещё не начал работу.</li>
      }
    </ol>
  `,
  styles: `
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .step {
      position: relative;
      display: grid;
      grid-template-columns: 24px 1fr auto;
      gap: var(--sp-3);
      padding-bottom: var(--sp-3);
    }
    .step:not(:last-child)::before {
      content: '';
      position: absolute;
      left: 11px;
      top: 24px;
      bottom: 0;
      width: 2px;
      background: var(--color-border);
    }
    .step--done:not(:last-child)::before {
      background: var(--color-accent);
    }
    .mark {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border: 1px solid var(--color-border);
      border-radius: var(--r-pill);
      background: var(--color-surface);
      color: var(--color-text-faint);
      font-size: var(--fs-xs);
    }
    .step--done .mark {
      border-color: var(--color-accent);
      background: var(--color-surface-accent);
      color: var(--color-text-strong);
    }
    .step--running .mark {
      border-color: var(--color-primary);
      color: var(--color-primary);
      animation: pulse 1s ease-in-out infinite;
    }
    .step--pending .title {
      color: var(--color-text-faint);
    }
    .title {
      color: var(--color-text-strong);
      font-size: var(--fs-md);
      font-weight: var(--fw-medium);
    }
    .who {
      color: var(--color-text-muted);
      font-weight: var(--fw-regular);
    }
    .detail {
      margin-top: 2px;
      font-size: var(--fs-sm);
    }
    .time {
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
      white-space: nowrap;
    }
    .log {
      margin-top: var(--sp-2);
      font-size: var(--fs-xs);
      summary {
        color: var(--color-text-muted);
        cursor: pointer;
      }
      pre {
        max-height: 240px;
        margin: var(--sp-2) 0 0;
        padding: var(--sp-3);
        overflow: auto;
        border-radius: var(--r-md);
        background: var(--color-surface-soft);
        white-space: pre-wrap;
        word-break: break-word;
      }
    }
    .empty {
      color: var(--color-text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepsTimelineComponent {
  readonly steps = input.required<AgentStep[]>();
}
