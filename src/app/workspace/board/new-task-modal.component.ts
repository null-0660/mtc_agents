import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TaskApi } from '../../core/api';
import { AGENT_TYPES, AgentType } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { ToastService } from '../../core/services/toast.service';
import { ModalComponent } from '../../shared/modal/modal.component';

/** Новая задача прямо с доски: название, описание, агент; можно сразу запустить. */
@Component({
  selector: 'app-new-task-modal',
  imports: [ModalComponent],
  template: `
    <app-modal [open]="open()" (closed)="close()" labelledBy="new-task-title" [width]="560">
      <h2 id="new-task-title" class="title">Новая задача</h2>
      <form class="form" (submit)="save($event, false)">
        <label class="field">
          <span class="field__label">Что сделать</span>
          <input class="input" name="title" autocomplete="off" placeholder="Например: Проверь качество таблицы кликов"
                 [value]="title()" (input)="title.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field__label">Подробности (необязательно)</span>
          <textarea class="input" name="description" rows="4" placeholder="Таблица, критерии приёмки, ограничения"
                    [value]="description()" (input)="description.set($any($event.target).value)"></textarea>
        </label>
        <label class="field">
          <span class="field__label">Агент</span>
          <select class="input" name="agent" (change)="agent.set($any($event.target).value || null)">
            <option value="" [selected]="!agent()">Автоматически — выберет Orchestrator</option>
            @for (a of agents; track a.id) {
              <option [value]="a.id" [selected]="agent() === a.id">{{ a.name }}</option>
            }
          </select>
        </label>
        <div class="row">
          <button type="submit" class="btn btn--outline" [disabled]="busy() || !title().trim()">Добавить на доску</button>
          <button type="button" class="btn btn--primary" [disabled]="busy() || !title().trim()" (click)="save($event, true)">
            Добавить и запустить
          </button>
        </div>
      </form>
    </app-modal>
  `,
  styles: `
    .title { font-size: var(--fs-xl); margin-bottom: var(--sp-4); }
    .form { display: flex; flex-direction: column; gap: var(--sp-3); }
    .field { display: flex; flex-direction: column; gap: var(--sp-1); }
    .field__label { color: var(--color-text-muted); font-size: var(--fs-xs); }
    textarea { resize: vertical; }
    .row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--sp-2); margin-top: var(--sp-2); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewTaskModalComponent {
  readonly open = input(false);
  readonly closed = output<void>();

  private readonly api = inject(TaskApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly agents = AGENT_TYPES.map((a) => ({ ...AGENT_PROFILES[a], id: a }));
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly agent = signal<AgentType | null>(null);
  protected readonly busy = signal(false);

  protected save(e: Event, run: boolean): void {
    e.preventDefault();
    const title = this.title().trim();
    if (!title) return;
    this.busy.set(true);
    this.api.create({ title, description: this.description().trim(), requestedAgent: this.agent() }).subscribe({
      next: (task) => {
        this.busy.set(false);
        this.reset();
        this.closed.emit();
        if (run) {
          this.api.run(task.id).subscribe({ error: () => undefined });
          this.router.navigate(['/workspace/chat', task.id]);
        } else {
          this.toast.show(`Задача ${task.id} добавлена в «Новые»`, 'success');
        }
      },
      error: () => this.busy.set(false), // текст ошибки показывает apiErrorInterceptor
    });
  }

  protected close(): void {
    this.reset();
    this.closed.emit();
  }

  private reset(): void {
    this.title.set('');
    this.description.set('');
    this.agent.set(null);
  }
}
