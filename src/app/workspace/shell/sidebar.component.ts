import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TASK_STATUS_LABEL } from '../../core/models';
import { TaskApi } from '../../core/api';
import { AuthService } from '../../core/services/auth.service';
import { SidebarLayoutService } from '../../core/services/sidebar-layout.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { NAV_ITEMS } from './nav-items';
import { recentWork } from '../../core/utils/task-agent';

/** Сайдбар рабочего пространства. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, AvatarComponent],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  host: { '[class.is-collapsed]': 'collapsed()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  /** Свёрнут до иконок (только на десктопе; мобильное меню всегда полное). */
  readonly collapsed = input(false);
  protected readonly layout = inject(SidebarLayoutService);
  protected readonly user = inject(AuthService).author;
  private readonly tasks = toSignal(inject(TaskApi).list(), { initialValue: [] });
  protected readonly items = NAV_ITEMS;
  protected readonly statusLabel = TASK_STATUS_LABEL;

  protected readonly reviewCount = computed(() => this.tasks().filter((t) => t.status === 'review').length);

  /** Недавние чаты — только задачи, с которыми работал сам пользователь. */
  protected readonly recent = computed(() => recentWork(this.tasks(), this.user()?.id, 5));
}
