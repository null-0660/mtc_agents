import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Task } from '../../core/models';
import { AgentNamePipe } from '../../shared/pipes';

/** «Текущая задача»: ID, название, агент и шаг, готовность в %. */
@Component({
  selector: 'app-current-task',
  imports: [RouterLink, AgentNamePipe],
  template: `
    @if (task(); as t) {
      <div class="info">
        <p class="eyebrow">Текущая задача · {{ t.id }}</p>
        <a class="title" [routerLink]="['/workspace/chat', t.id]">{{ t.title }}</a>
        <p class="desc">{{ t.description }}</p>
      </div>
      <span class="chip chip--dark">В работе</span>
      <div class="progress-box">
        <div class="progress-box__row">
          <span>Готовность</span>
          <b>{{ pct() }}%</b>
        </div>
        <div class="progress"><div class="progress__bar" [style.width.%]="pct()"></div></div>
        <p class="step">{{ (running()?.agent ?? t.agent) | agentName }} · {{ running()?.title ?? 'в очереди' }}</p>
      </div>
    } @else {
      <p class="empty">Сейчас никто не работает. Поставьте задачу в чате — агент возьмёт её сразу.</p>
      <a routerLink="/workspace/chat" class="btn btn--primary btn--sm">Новая задача</a>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--sp-6);
      padding: var(--sp-4) var(--sp-5);
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      background: var(--color-surface-soft);
    }
    .info {
      flex: 1;
      min-width: 0;
    }
    .title {
      display: block;
      margin-top: var(--sp-1);
      color: var(--color-text-strong);
      font-size: var(--fs-lg);
      font-weight: var(--fw-semibold);
    }
    .title:hover {
      text-decoration: underline;
    }
    .desc {
      margin-top: var(--sp-1);
      overflow: hidden;
      font-size: var(--fs-sm);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .progress-box {
      flex: 0 0 240px;
    }
    .progress-box__row {
      display: flex;
      justify-content: space-between;
      margin-bottom: var(--sp-2);
      font-size: var(--fs-xs);
    }
    .progress-box__row b {
      color: var(--color-text-strong);
      font-size: var(--fs-lg);
    }
    .step {
      margin-top: var(--sp-2);
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
    }
    .empty {
      flex: 1;
    }
    @media (max-width: 800px) {
      :host {
        flex-wrap: wrap;
      }
      .progress-box {
        flex-basis: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CurrentTaskComponent {
  readonly task = input<Task | null>(null);

  protected readonly running = computed(() => this.task()?.steps.find((s) => s.state !== 'done') ?? null);
  protected readonly pct = computed(() => {
    const t = this.task();
    if (!t || !t.steps.length) return 0;
    return Math.round((t.steps.filter((s) => s.state === 'done').length / t.steps.length) * 100);
  });
}
