import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TaskApi } from '../../core/api';
import { TaskEvent } from '../../core/models';
import { formatDay } from '../../core/utils/format';
import { AgentNamePipe } from '../../shared/pipes';

type Who = 'all' | 'human' | 'agent';

interface Row extends TaskEvent {
  taskId: string;
  taskTitle: string;
}

/** История: все события всех задач по дням, фильтр «люди / агенты». */
@Component({
  selector: 'app-history-page',
  imports: [RouterLink, AgentNamePipe],
  template: `
    <div class="bar" role="group" aria-label="Кто">
      @for (f of filters; track f.id) {
        <button type="button" class="chip" [class.chip--dark]="who() === f.id" (click)="who.set(f.id)">{{ f.label }}</button>
      }
      <span class="muted count">{{ total() }} событий</span>
    </div>

    @for (g of groups(); track g.day) {
      <section class="day">
        <h3 class="day__title">{{ g.day }}</h3>
        <ul class="rows">
          @for (r of g.rows; track r.id) {
            <li class="row" [class.row--human]="r.actorKind === 'human'">
              <time>{{ time(r.at) }}</time>
              <span class="who">{{ r.actorKind === 'human' ? r.actor : (r.actor | agentName) }}</span>
              <span class="text">{{ r.text }}</span>
              <a class="task" [routerLink]="['/workspace/task', r.taskId]" [title]="r.taskTitle">{{ r.taskId }}</a>
            </li>
          }
        </ul>
      </section>
    } @empty {
      <p class="muted">Пока пусто.</p>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: var(--content-max);
      padding: var(--sp-6) var(--sp-8) var(--sp-10);
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-2);
      margin-bottom: var(--sp-5);
    }
    .count {
      margin-left: auto;
      font-size: var(--fs-sm);
    }
    .day {
      margin-bottom: var(--sp-6);
    }
    .day__title {
      margin-bottom: var(--sp-2);
      font-size: var(--fs-md);
      text-transform: capitalize;
    }
    .rows {
      margin: 0;
      padding: 0;
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      background: var(--color-surface);
      list-style: none;
    }
    .row {
      display: grid;
      grid-template-columns: 48px 140px minmax(0, 1fr) auto;
      gap: var(--sp-3);
      align-items: baseline;
      padding: var(--sp-3) var(--sp-4);
      border-bottom: 1px solid var(--color-border);
      font-size: var(--fs-sm);
    }
    .row:last-child {
      border-bottom: 0;
    }
    time {
      color: var(--color-text-faint);
      font-variant-numeric: tabular-nums;
    }
    .who {
      color: var(--color-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row--human .who {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
    }
    .task {
      color: var(--color-text-muted);
      font-size: var(--fs-xs);
      text-decoration: underline;
    }
    @media (max-width: 640px) {
      :host {
        padding: var(--sp-4);
      }
      .row {
        grid-template-columns: 44px minmax(0, 1fr) auto;
      }
      .text {
        grid-column: 2 / -1;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryPage {
  protected readonly filters: { id: Who; label: string }[] = [
    { id: 'all', label: 'Все' },
    { id: 'human', label: 'Люди' },
    { id: 'agent', label: 'Агенты' },
  ];
  protected readonly who = signal<Who>('all');

  private readonly tasks = toSignal(inject(TaskApi).list(), { initialValue: [] });

  private readonly rows = computed<Row[]>(() => {
    const w = this.who();
    return this.tasks()
      .flatMap((t) => t.events.map((e) => ({ ...e, taskId: t.id, taskTitle: t.title })))
      .filter((r) => w === 'all' || r.actorKind === w)
      .sort((a, b) => b.at.localeCompare(a.at));
  });

  protected readonly total = computed(() => this.rows().length);

  protected readonly groups = computed(() => {
    const out: { day: string; rows: Row[] }[] = [];
    for (const r of this.rows()) {
      const day = formatDay(r.at);
      const last = out[out.length - 1];
      if (last?.day === day) last.rows.push(r);
      else out.push({ day, rows: [r] });
    }
    return out;
  });

  protected time(iso: string): string {
    return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
}
