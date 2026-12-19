import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TaskApi } from '../../core/api';
import { AGENT_TYPES, AgentType, Task, TaskStatus } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { GithubImportModalComponent } from '../github-import/github-import-modal.component';
import { taskAgent, taskLabel } from '../../core/utils/task-agent';
import { TaskCardComponent } from './task-card.component';
import { NewTaskModalComponent } from './new-task-modal.component';
import { ToastService } from '../../core/services/toast.service';

interface Column {
  id: string;
  title: string;
  statuses: TaskStatus[];
}

/** Доска задач: Новые → В работе → Готово к проверке → Принято («На доработке» — в колонке «В работе»). */
const COLUMNS: Column[] = [
  { id: 'new', title: 'Новые', statuses: ['new'] },
  { id: 'work', title: 'В работе', statuses: ['in_progress', 'rework'] },
  { id: 'review', title: 'Готово к проверке', statuses: ['review'] },
  { id: 'accepted', title: 'Принято', statuses: ['accepted'] },
];

/** По чему ищет поиск: ID, название, описание, метка, номер Issue. */
function searchText(t: Task): string {
  return [t.id, t.title, t.description, taskLabel(t) ?? '', t.source ? `#${t.source.number}` : '']
    .join('\n')
    .toLowerCase();
}

@Component({
  selector: 'app-board-page',
  imports: [TaskCardComponent, GithubImportModalComponent, NewTaskModalComponent],
  templateUrl: './board.page.html',
  styleUrl: './board.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardPage {
  private readonly api = inject(TaskApi);
  private readonly tasks = toSignal(this.api.list(), { initialValue: [] as Task[] });

  protected readonly agents = AGENT_TYPES.map((a) => ({ ...AGENT_PROFILES[a], id: a }));
  protected readonly filter = signal<AgentType | null>(null);
  protected readonly query = signal('');
  protected readonly importOpen = signal(false);
  protected readonly newOpen = signal(false);
  protected readonly loading = signal(false);
  private readonly toast = inject(ToastService);
  protected readonly empty = computed(() => this.tasks().length === 0);

  protected readonly columns = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    const visible = this.tasks().filter(
      (t) => (!f || taskAgent(t) === f) && (!q || searchText(t).includes(q)),
    );
    return COLUMNS.map((c) => ({
      ...c,
      tasks: visible
        .filter((t) => c.statuses.includes(t.status))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    }));
  });

  protected loadControl(): void {
    this.loading.set(true);
    this.api.loadControlSet().subscribe({
      next: (n) => {
        this.loading.set(false);
        this.toast.show(n ? `Добавлено контрольных задач: ${n}` : 'Контрольные задачи уже на доске', 'success');
      },
      error: () => this.loading.set(false), // текст ошибки показывает apiErrorInterceptor
    });
  }

  protected run(id: string): void {
    // Ошибки (в т.ч. лимит запусков 402/429) показывает apiErrorInterceptor.
    this.api.run(id).subscribe({ error: () => undefined });
  }
}
