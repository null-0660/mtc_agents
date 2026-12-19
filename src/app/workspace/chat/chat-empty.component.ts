import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TaskApi } from '../../core/api';
import { TASK_SUGGESTIONS } from '../../core/data/seed-tasks';
import { HttpErrorResponse } from '@angular/common/http';
import { ToastService } from '../../core/services/toast.service';
import { GithubImportModalComponent } from '../github-import/github-import-modal.component';
import { ComposerComponent, ComposerSubmit } from './composer.component';
import { AgentNoteComponent } from './agent-note.component';

interface Line {
  who: 'me' | 'orchestrator';
  text: string;
  at: string;
}

/** Пустой чат: «С чего начнём?» + подсказки + поле ввода. */
@Component({
  selector: 'app-chat-empty',
  imports: [ComposerComponent, GithubImportModalComponent, AgentNoteComponent],
  template: `
    @if (lines().length) {
      <div class="talk" aria-live="polite">
        @for (l of lines(); track $index) {
          @if (l.who === 'me') {
            <p class="mine">{{ l.text }}</p>
          } @else {
            <app-agent-note [text]="l.text" [at]="l.at" />
          }
        }
        @if (thinking()) {
          <app-agent-note [typing]="true" />
        }
      </div>
    }
    <div class="intro">
      @if (!lines().length) {
        <h2 class="title">С чего начнём?</h2>
      }
      <p class="lead">Поставьте задачу по данным — Orchestrator выберет агента, а вы проверите результат.</p>
      <div class="chips">
        @for (s of suggestions; track s.title) {
          <button type="button" class="chip chip--button" (click)="composer().fill(s.title)">{{ s.title }}</button>
        }
        <button type="button" class="chip chip--button chip--outline" (click)="importOpen.set(true)">↓ Импорт из GitHub Issues</button>
      </div>
    </div>
    <app-composer (submitted)="submit($event)" />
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
    .talk {
      display: flex;
      flex: 1;
      flex-direction: column;
      justify-content: flex-end;
      gap: var(--sp-2);
      min-height: 0;
      overflow-y: auto;
    }
    .mine {
      align-self: flex-end;
      max-width: 80%;
      padding: var(--sp-3) var(--sp-4);
      border-radius: var(--r-md);
      background: var(--color-primary);
      color: var(--color-text-inverse);
      font-size: var(--fs-md);
      white-space: pre-line;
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
  /** Разговор с Orchestrator до создания задачи (вопросы, приветствия). */
  protected readonly lines = signal<Line[]>([]);
  protected readonly thinking = signal(false);

  /** Задача — создаём и открываем её чат; вопрос — Orchestrator отвечает здесь же, без задачи и агента. */
  protected submit(raw: ComposerSubmit): void {
    if (this.thinking()) return;
    // Команды: «/задача …» — сразу задача агенту, «/вопрос …» — только ответ Orchestrator
    const cmd = /^\/(задача|вопрос)\s*/i.exec(raw.text);
    const e = cmd ? { ...raw, text: raw.text.slice(cmd[0].length).trim() } : raw;
    if (!e.text) return;
    const forceChat = cmd?.[1].toLowerCase() === 'вопрос';
    if (cmd?.[1].toLowerCase() === 'задача' || (!forceChat && (e.agent || e.attachment))) {
      this.create(e);
      return;
    }
    const at = new Date().toISOString();
    this.lines.update((l) => [...l, { who: 'me', text: e.text, at }]);
    this.thinking.set(true);
    this.api.ask(e.text, forceChat).subscribe({
      next: (r) => {
        this.thinking.set(false);
        if (r.kind === 'task' && !forceChat) {
          this.create(e);
          return;
        }
        const reply = r.kind === 'chat' ? r.reply : '';
        this.lines.update((l) => [...l, { who: 'orchestrator', text: reply, at: new Date().toISOString() }]);
      },
      // Не смогли спросить — считаем сообщение задачей, как раньше
      error: () => {
        this.thinking.set(false);
        if (!forceChat) this.create(e);
      },
    });
  }

  private create(e: ComposerSubmit): void {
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
