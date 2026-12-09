import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TaskApi } from '../../core/api';
import { TASK_SUGGESTIONS } from '../../core/data/seed-tasks';
import { HttpErrorResponse } from '@angular/common/http';
import { ToastService } from '../../core/services/toast.service';
import { GithubImportModalComponent } from '../github-import/github-import-modal.component';
import { ComposerComponent, ComposerSubmit } from './composer.component';

/** Пустой чат: «С чего начнём?» + подсказки + поле ввода. */
@Component({
  selector: 'app-chat-empty',
  imports: [ComposerComponent, GithubImportModalComponent],
  template: `
    <div class="intro">
      <h2 class="title">С чего начнём?</h2>
      <p class="lead">Поставьте задачу по данным — Orchestrator выберет агента, а вы проверите результат.</p>
      <div class="chips">
        @for (s of suggestions; track s.title) {
          <button type="button" class="chip chip--button" (click)="composer().fill(s.title)">{{ s.title }}</button>
        }
        <button type="button" class="chip chip--button chip--outline" (click)="importOpen.set(true)">↓ Импорт из GitHub Issues</button>
      </div>
    </div>
    <app-composer (submitted)="create($event)" />
    <app-github-import-modal [open]="importOpen()" (closed)="importOpen.set(false)" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: var(--sp-6);
      height: 100%;
      padding: var(--sp-8) var(--sp-8) var(--sp-6);
    }
    .title {
      font-size: var(--fs-2xl);
    }
    .lead {
      margin-top: var(--sp-2);
      font-size: var(--fs-base);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      margin-top: var(--sp-4);
    }
    .chips .chip {
      height: 32px;
      font-size: var(--fs-md);
      box-shadow: var(--shadow-xs);
    }
    @media (max-width: 560px) {
      :host {
        padding: var(--sp-4);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEmptyComponent {
  private readonly api = inject(TaskApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly composer = viewChild.required(ComposerComponent);
  protected readonly suggestions = TASK_SUGGESTIONS;
  protected readonly importOpen = signal(false);

  protected create(e: ComposerSubmit): void {
    this.api
      .create({ title: e.text, requestedAgent: e.agent, attachment: e.attachment ?? undefined })
      .subscribe({
        next: (task) => this.router.navigate(['/workspace/chat', task.id]),
        // HTTP-ошибки (лимит запусков и др.) уже показал apiErrorInterceptor.
        error: (err: Error) => {
          if (!(err instanceof HttpErrorResponse)) this.toast.show(err.message, 'error');
        },
      });
  }
}
