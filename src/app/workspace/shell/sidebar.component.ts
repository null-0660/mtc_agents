import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TASK_STATUS_LABEL } from '../../core/models';
import { TaskApi } from '../../core/api';
import { AuthService } from '../../core/services/auth.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { NAV_ITEMS } from './nav-items';

/** Сайдбар рабочего пространства. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, AvatarComponent],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  protected readonly user = inject(AuthService).author;
  private readonly tasks = toSignal(inject(TaskApi).list(), { initialValue: [] });
  protected readonly items = NAV_ITEMS;
  protected readonly statusLabel = TASK_STATUS_LABEL;

  protected readonly reviewCount = computed(() => this.tasks().filter((t) => t.status === 'review').length);

  /** Недавние чаты — последние изменённые задачи. */
  protected readonly recent = computed(() =>
    [...this.tasks()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
  );
}
