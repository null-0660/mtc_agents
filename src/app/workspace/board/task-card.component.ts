import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Task } from '../../core/models';
import { AgentBadgeComponent } from '../../shared/agent-badge.component';
import { StampPipe } from '../../shared/pipes';
import { taskAgent, taskLabel } from '../../core/utils/task-agent';

/** Карточка на доске: ID, название, агент, прогресс/тесты, автор и время. */
@Component({
  selector: 'app-task-card',
  imports: [RouterLink, AgentBadgeComponent, StampPipe],
  template: `
    @let t = task();
    <a [routerLink]="['/workspace/task', t.id]" class="link">
      <div class="top">
        <span class="id">
          {{ t.id }}
          @if (label(); as l) {
            <span class="label">{{ l }}</span>
          }
        </span>
        @if (t.status === 'rework') {
          <span class="tag tag--rework">На доработке</span>
        } @else if (t.attempt > 1) {
          <span class="tag">Попытка {{ t.attempt }}</span>
        }
      </div>
      <p class="title">{{ t.title }}</p>
      <app-agent-badge class="sm" [agent]="agent()" />

      @if (t.status === 'in_progress') {
        <div class="progress"><div class="progress__bar" [style.width.%]="progress()"></div></div>
        <p class="meta">{{ running()?.title ?? 'Запуск…' }}</p>
      } @else if (t.tests.length) {
        <p class="meta">Тесты ✓ {{ passed() }}/{{ t.tests.length }}{{ t.commit ? ' · ' + t.commit.sha : '' }}</p>
      }
      <p class="sign">{{ t.created.by.name }} · {{ t.updatedAt | stamp }}</p>
    </a>
    @if (t.status === 'new') {
      <button type="button" class="btn btn--secondary btn--sm run" (click)="run.emit()">▶ Запустить агента</button>
    }
  `,
  styles: `
    :host {
      display: block;
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      background: var(--color-surface);
      transition:
        box-shadow var(--dur-fast) ease,
        border-color var(--dur-fast) ease;
    }
    :host:hover {
      border-color: var(--color-accent);
      box-shadow: var(--shadow-sm);
    }
    .link {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      padding: var(--sp-3);
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .id {
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
      font-weight: var(--fw-medium);
    }
    .id {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .label {
      padding: 0 var(--sp-2);
      border: 1px solid var(--color-border);
      border-radius: var(--r-pill);
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
      font-weight: var(--fw-medium);
    }
    .tag {
      padding: 0 var(--sp-2);
      border-radius: var(--r-xs);
      background: var(--color-surface-soft);
      font-size: var(--fs-2xs);
    }
    .tag--rework {
      background: var(--c-danger-soft);
      color: var(--c-danger);
    }
    .title {
      color: var(--color-text-strong);
      font-size: var(--fs-md);
      font-weight: var(--fw-medium);
      line-height: var(--lh-tight);
    }
    .meta,
    .sign {
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
    }
    .sign {
      color: var(--color-text-faint);
    }
    .run {
      width: calc(100% - var(--sp-6));
      margin: 0 var(--sp-3) var(--sp-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaskCardComponent {
  readonly task = input.required<Task>();
  readonly run = output<void>();

  protected readonly agent = computed(() => taskAgent(this.task()));
  protected readonly label = computed(() => taskLabel(this.task()));
  protected readonly passed = computed(() => this.task().tests.filter((t) => t.passed).length);
  protected readonly running = computed(() => this.task().steps.find((s) => s.state === 'running') ?? null);
  protected readonly progress = computed(() => {
    const s = this.task().steps;
    return s.length ? (s.filter((x) => x.state === 'done').length / s.length) * 100 : 0;
  });
}
