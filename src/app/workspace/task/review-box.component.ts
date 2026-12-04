import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TaskStatus } from '../../core/models';

/** Human Review: комментарий + «Принять» / «Вернуть на доработку» (возврат — только с комментарием). */
@Component({
  selector: 'app-review-box',
  template: `
    <h3 class="card__title">Human Review</h3>
    @switch (status()) {
      @case ('review') {
        <p class="hint">Агент закончил. Проверьте отчёт, тесты и коммит.</p>
      }
      @case ('accepted') {
        <p class="hint ok">✓ Принято. Можно оставить комментарий.</p>
      }
      @case ('rework') {
        <p class="hint">Вернули на доработку — агент перезапустится с учётом комментария.</p>
      }
      @default {
        <p class="hint">Кнопки решения станут активны, когда агент поставит статус «Готово к проверке».</p>
      }
    }

    <label class="visually-hidden" for="review-comment">Комментарий</label>
    <textarea
      id="review-comment"
      class="input"
      rows="3"
      placeholder="Комментарий: что проверили или что исправить"
      [value]="text()"
      (input)="text.set($any($event.target).value)"
    ></textarea>
    @if (needComment()) {
      <p class="error">Для возврата на доработку напишите, что исправить.</p>
    }

    <div class="actions">
      @if (status() === 'review') {
        <button type="button" class="btn btn--primary" (click)="onAccept()">✓ Принять</button>
        <button type="button" class="btn btn--danger" (click)="onRework()">↺ Вернуть на доработку</button>
      } @else {
        <button type="button" class="btn btn--secondary" [disabled]="!text().trim()" (click)="onComment()">
          Оставить комментарий
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--sp-4);
      border: 1px solid var(--color-accent);
      border-radius: var(--r-md);
      background: var(--color-surface-soft);
      scroll-margin-top: calc(var(--topbar-h) + var(--sp-4));
    }
    .hint {
      margin: var(--sp-1) 0 var(--sp-3);
      font-size: var(--fs-sm);
    }
    .ok {
      color: var(--c-success);
    }
    .error {
      margin-top: var(--sp-1);
      color: var(--c-danger);
      font-size: var(--fs-xs);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      margin-top: var(--sp-3);
    }
    .actions .btn {
      flex: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewBoxComponent {
  readonly status = input.required<TaskStatus>();
  readonly accept = output<string>();
  readonly rework = output<string>();
  readonly comment = output<string>();

  protected readonly text = signal('');
  private readonly tried = signal(false);
  protected readonly needComment = computed(() => this.tried() && !this.text().trim());

  protected onAccept(): void {
    this.accept.emit(this.text().trim());
    this.reset();
  }

  protected onRework(): void {
    this.tried.set(true);
    if (!this.text().trim()) return;
    this.rework.emit(this.text().trim());
    this.reset();
  }

  protected onComment(): void {
    this.comment.emit(this.text().trim());
    this.reset();
  }

  private reset(): void {
    this.text.set('');
    this.tried.set(false);
  }
}
