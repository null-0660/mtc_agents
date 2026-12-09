import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TaskApi } from '../../core/api';
import { AGENT_TYPES, AgentType, Task, TaskStatus } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { GithubImportModalComponent } from '../github-import/github-import-modal.component';
import { TaskCardComponent } from './task-card.component';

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

@Component({
  selector: 'app-board-page',
  imports: [RouterLink, TaskCardComponent, GithubImportModalComponent],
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

  protected readonly columns = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    const visible = this.tasks().filter(
      (t) =>
        (!f || t.agent === f || (!t.agent && t.requestedAgent === f)) &&
        (!q || t.title.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)),
    );
    return COLUMNS.map((c) => ({
      ...c,
      tasks: visible
        .filter((t) => c.statuses.includes(t.status))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    }));
  });

  protected run(id: string): void {
    // Ошибки (в т.ч. лимит запусков 402/429) показывает apiErrorInterceptor.
    this.api.run(id).subscribe({ error: () => undefined });
  }
}
