import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TASK_STATUS_LABEL, TaskStatus } from '../core/models';

@Component({
  selector: 'app-status-badge',
  template: `
    @if (failed() && status() === 'review') {
      <span class="badge badge--failed">Не выполнено — нужна помощь</span>
    } @else {
      <span class="badge" [class]="'badge badge--' + status()">{{ label[status()] }}</span>
    }
  `,
  styles: `
    .badge {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-1);
      height: 24px;
      padding: 0 var(--sp-3);
      border-radius: var(--r-xs);
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      white-space: nowrap;
    }
    .badge::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: var(--r-pill);
      background: currentColor;
    }
    .badge--new {
      background: var(--color-surface-soft);
      color: var(--color-text-muted);
      border: 1px solid var(--color-border);
    }
    .badge--in_progress {
      background: var(--color-primary);
      color: var(--color-text-inverse);
    }
    .badge--in_progress::before {
      animation: pulse 1.2s ease-in-out infinite;
    }
    .badge--review {
      background: var(--color-surface-accent);
      color: var(--color-text-strong);
      border: 1px solid var(--color-accent);
    }
    .badge--accepted {
      background: var(--c-success-soft);
      color: var(--c-success);
    }
    .badge--failed {
      background: var(--c-danger-soft);
      color: var(--c-danger);
      border: 1px solid var(--c-danger);
    }
    .badge--rework {
      background: var(--c-danger-soft);
      color: var(--c-danger);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadgeComponent {
  readonly status = input.required<TaskStatus>();
  /** Агент не справился (run.success === false): вместо «Готово к проверке» — «Не выполнено». */
  readonly failed = input(false);
  protected readonly label = TASK_STATUS_LABEL;
}
