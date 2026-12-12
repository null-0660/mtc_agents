import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TASK_STATUS_LABEL } from '../../core/models';
import { TaskApi } from '../../core/api';
import { AuthService } from '../../core/services/auth.service';
import { SidebarLayoutService } from '../../core/services/sidebar-layout.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { NAV_ITEMS } from './nav-items';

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

  /**
   * Недавние чаты — только задачи, с которыми работал сам пользователь: созданные им в чате
   * или импортированные и уже запущенные/обсуждённые. Задачи, подтянутые из GitHub автоматически
   * и ещё не тронутые, сюда не попадают — у нового пользователя список пуст.
   */
  protected readonly recent = computed(() => {
    const me = this.user()?.id;
    if (me == null) return [];
    return this.tasks()
      .filter((t) => String(t.created.by.id) === String(me))
      .filter((t) => !t.source || t.events.some((e) => e.type !== 'created'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5);
  });
}
