import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TASK_STATUS_LABEL } from '../../core/models';
import { TaskApi } from '../../core/api';
import { AuthService } from '../../core/services/auth.service';
import { SidebarLayoutService } from '../../core/services/sidebar-layout.service';
import { HiddenChatsService } from '../../core/services/hidden-chats.service';
import { ToastService } from '../../core/services/toast.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { HelpModalComponent } from './help-modal.component';
import { NAV_ITEMS } from './nav-items';
import { recentWork } from '../../core/utils/task-agent';

/** Сайдбар рабочего пространства. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, AvatarComponent, HelpModalComponent],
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
  private readonly hidden = inject(HiddenChatsService);
  private readonly toast = inject(ToastService);
  protected readonly recent = computed(() => {
    const hidden = this.hidden.ids();
    return recentWork(this.tasks().filter((t) => !hidden.has(t.id)), this.user()?.id, 5);
  });

  protected readonly helpOpen = signal(false);
  protected readonly showHidden = signal(false);
  protected readonly hiddenTasks = computed(() => {
    const hidden = this.hidden.ids();
    return this.tasks().filter((t) => hidden.has(t.id));
  });

  protected restore(e: Event, id: string): void {
    e.preventDefault();
    e.stopPropagation();
    this.hidden.show(id);
  }

  /** Скрыть чат из «Недавних» — задача остаётся на доске и в истории. */
  protected hide(e: Event, id: string): void {
    e.preventDefault();
    e.stopPropagation();
    this.hidden.hide(id);
    this.toast.show('Чат скрыт из недавних. Он остаётся на доске задач', 'info');
  }
}
