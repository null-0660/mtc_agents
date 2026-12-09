import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { TaskApi } from '../../core/api';
import { ToastService } from '../../core/services/toast.service';
import { AgentBadgeComponent } from '../../shared/agent-badge.component';
import { MinutesPipe, StampPipe } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { ActivityComponent } from './activity.component';
import { ReportViewComponent } from './report-view.component';
import { ReviewBoxComponent } from './review-box.component';
import { StepsTimelineComponent } from './steps-timeline.component';
import { TestsListComponent } from './tests-list.component';

/** Карточка задачи: агент, план, шаги, тесты, коммит, отчёт, Human Review, история. */
@Component({
  selector: 'app-task-page',
  imports: [
    RouterLink,
    AgentBadgeComponent,
    StatusBadgeComponent,
    StampPipe,
    MinutesPipe,
    StepsTimelineComponent,
    TestsListComponent,
    ReportViewComponent,
    ReviewBoxComponent,
    ActivityComponent,
  ],
  templateUrl: './task.page.html',
  styleUrl: './task.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaskPage {
  readonly id = input.required<string>();

  private readonly api = inject(TaskApi);
  private readonly toast = inject(ToastService);

  protected readonly task = toSignal(toObservable(this.id).pipe(switchMap((id) => this.api.get(id))));
  protected readonly passed = computed(() => this.task()?.tests.filter((t) => t.passed).length ?? 0);

  protected accept(comment: string): void {
    this.api.accept(this.id(), comment).subscribe(() => this.toast.show('Задача принята', 'success'));
  }

  protected rework(comment: string): void {
    this.api.requestRework(this.id(), comment).subscribe(() => this.toast.show('Вернули на доработку — агент перезапустится'));
  }

  protected comment(text: string): void {
    this.api.addComment(this.id(), text).subscribe();
  }

  protected run(): void {
    // Ошибки (в т.ч. лимит запусков 402/429) показывает apiErrorInterceptor.
    this.api.run(this.id()).subscribe({ error: () => undefined });
  }
}
