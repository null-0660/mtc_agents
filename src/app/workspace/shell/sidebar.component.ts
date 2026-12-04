import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TASK_STATUS_LABEL } from '../../core/models';
import { SessionService } from '../../core/services/session.service';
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
  readonly openSettings = output<void>();

  private readonly session = inject(SessionService);
  protected readonly user = this.session.user;
  protected readonly items = NAV_ITEMS;
  protected readonly statusLabel = TASK_STATUS_LABEL;

  protected readonly reviewCount = computed(() => this.session.tasks().filter((t) => t.status === 'review').length);

  /** Недавние чаты — последние изменённые задачи. */
  protected readonly recent = computed(() =>
    [...this.session.tasks()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
  );
}
