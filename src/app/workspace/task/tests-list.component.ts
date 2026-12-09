import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestResult } from '../../core/models';

@Component({
  selector: 'app-tests-list',
  template: `
    <ul class="list">
      @for (t of tests(); track t.name) {
        <li [class.fail]="!t.passed">
          <span class="mark">{{ t.passed ? '✓' : '✕' }}</span>
          <span class="name">{{ t.name }}</span>
          <span class="ms">{{ t.durationMs }} мс</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--color-border);
      font-size: var(--fs-sm);
      animation: rise var(--dur-base) var(--ease-out);
    }
    li:last-child {
      border-bottom: 0;
    }
    .mark {
      color: var(--c-success);
      font-weight: var(--fw-semibold);
    }
    .fail .mark {
      color: var(--c-danger);
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .ms {
      flex: none;
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestsListComponent {
  readonly tests = input.required<TestResult[]>();
}
