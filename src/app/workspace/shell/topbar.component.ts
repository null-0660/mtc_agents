import { ViewModeService } from '../../core/services/view-mode.service';
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { TaskApi } from '../../core/api';
import { SessionMenuComponent } from '../../shared/session-menu/session-menu.component';
import { TOP_TABS } from './nav-items';

/** Топбар: крошки + заголовок, вкладки, статус команды, «Поделиться» (новый чат — в сайдбаре). */
@Component({
  selector: 'app-topbar',
  imports: [RouterLink, RouterLinkActive, SessionMenuComponent],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopbarComponent {
  readonly toggleMenu = output<void>();

  private readonly router = inject(Router);
  protected readonly view = inject(ViewModeService);
  private readonly tasks = toSignal(inject(TaskApi).list(), { initialValue: [] });
  protected readonly tabs = TOP_TABS;

  private readonly routeData = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => {
        let r = this.router.routerState.snapshot.root;
        let data: Record<string, unknown> = {};
        let params: Record<string, string> = {};
        while (r) {
          data = { ...data, ...r.data };
          params = { ...params, ...r.params };
          r = r.firstChild!;
        }
        return { data, params };
      }),
      takeUntilDestroyed(),
    ),
    { requireSync: true },
  );

  protected readonly section = computed(() => String(this.routeData().data['section'] ?? 'Рабочее пространство'));

  /** В чате/задаче заголовок — название задачи. */
  protected readonly title = computed(() => {
    const { data, params } = this.routeData();
    const id = params['id'];
    if (id) {
      const task = this.tasks().find((t) => t.id === id);
      if (task) return task.title;
    }
    return String(data['title'] ?? '');
  });

  protected readonly working = computed(() => this.tasks().filter((t) => t.status === 'in_progress').length);
}
