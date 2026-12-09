import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { GithubIssue } from '../../core/models';

/** Строка Issue: номер, заголовок, метки, «Импортировать». */
@Component({
  selector: 'app-issue-row',
  template: `
    <div class="main">
      <a class="title" [href]="issue().url" target="_blank" rel="noopener">
        <span class="num">#{{ issue().number }}</span> {{ issue().title }}
      </a>
      <div class="labels">
        @if (issue().state === 'closed') {
          <span class="chip chip--outline">закрыт</span>
        }
        @for (l of issue().labels; track l) {
          <span class="chip">{{ l }}</span>
        }
      </div>
    </div>
    <button type="button" class="btn btn--secondary btn--sm" [disabled]="busy()" (click)="import.emit(issue())">
      {{ busy() ? 'Импорт…' : 'Импортировать' }}
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) 0;
      border-bottom: 1px solid var(--color-border);
    }
    .main {
      flex: 1;
      min-width: 0;
    }
    .title {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
      &:hover {
        text-decoration: underline;
      }
    }
    .num {
      color: var(--color-text-faint);
    }
    .labels {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-1);
      margin-top: var(--sp-1);
    }
    @media (max-width: 560px) {
      :host {
        flex-direction: column;
        align-items: stretch;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IssueRowComponent {
  readonly issue = input.required<GithubIssue>();
  readonly busy = input(false);
  readonly import = output<GithubIssue>();
}
