import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { parseMarkdown } from '../../core/utils/markdown';

/** Markdown статьи как есть (без innerHTML). Mermaid и прочий код — блоком кода. */
@Component({
  selector: 'app-markdown',
  imports: [NgTemplateOutlet],
  template: `
    <ng-template #inline let-content>
      @for (s of content; track $index) {
        @if (s.href) {
          <a [href]="s.href" target="_blank" rel="noopener" [class.b]="s.bold">{{ s.text }}</a>
        } @else if (s.code) {
          <code [class.b]="s.bold">{{ s.text }}</code>
        } @else if (s.bold) {
          <b>{{ s.text }}</b>
        } @else if (s.italic) {
          <i>{{ s.text }}</i>
        } @else {
          {{ s.text }}
        }
      }
    </ng-template>

    @for (b of blocks(); track $index) {
      @switch (b.kind) {
        @case ('heading') {
          <p class="h" [class]="'h h' + b.level" role="heading" [attr.aria-level]="b.level + 1">
            <ng-container *ngTemplateOutlet="inline; context: { $implicit: b.content }" />
          </p>
        }
        @case ('paragraph') {
          <p><ng-container *ngTemplateOutlet="inline; context: { $implicit: b.content }" /></p>
        }
        @case ('quote') {
          <blockquote><ng-container *ngTemplateOutlet="inline; context: { $implicit: b.content }" /></blockquote>
        }
        @case ('list') {
          <div class="list">
            @for (it of b.items; track $index) {
              <div class="li" [style.padding-left]="'calc(' + it.depth + ' * var(--sp-5))'">
                <span class="marker">{{ it.marker }}</span>
                <span><ng-container *ngTemplateOutlet="inline; context: { $implicit: it.content }" /></span>
              </div>
            }
          </div>
        }
        @case ('table') {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  @for (c of b.head; track $index) {
                    <th><ng-container *ngTemplateOutlet="inline; context: { $implicit: c }" /></th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (r of b.rows; track $index) {
                  <tr>
                    @for (c of r; track $index) {
                      <td><ng-container *ngTemplateOutlet="inline; context: { $implicit: c }" /></td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @case ('code') {
          <pre [attr.data-lang]="b.lang || null"><code>{{ b.text }}</code></pre>
        }
        @case ('hr') {
          <hr />
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      line-height: var(--lh-relaxed);
      overflow-wrap: anywhere;
    }
    p,
    blockquote,
    .list,
    .table-wrap,
    pre {
      margin: 0 0 var(--sp-3);
    }
    .h {
      margin: var(--sp-5) 0 var(--sp-2);
      color: var(--color-text-strong);
      font-weight: var(--fw-semibold);
      line-height: var(--lh-tight);
    }
    .h1 {
      font-size: var(--fs-xl);
    }
    .h2 {
      font-size: var(--fs-lg);
    }
    .h3,
    .h4,
    .h5,
    .h6 {
      font-size: var(--fs-base);
    }
    b,
    .b {
      color: var(--color-text-strong);
      font-weight: var(--fw-semibold);
    }
    a {
      text-decoration: underline;
    }
    code {
      padding: 0 var(--sp-1);
      border-radius: var(--r-xs);
      background: var(--color-surface-soft);
      font-size: 0.92em;
    }
    pre {
      padding: var(--sp-3) var(--sp-4);
      border-radius: var(--r-sm);
      background: var(--color-surface-soft);
      font-size: var(--fs-sm);
      overflow-x: auto;
      code {
        padding: 0;
        background: none;
      }
    }
    pre[data-lang]::before {
      content: attr(data-lang);
      display: block;
      margin-bottom: var(--sp-2);
      color: var(--color-text-faint);
      font-size: var(--fs-xs);
    }
    blockquote {
      padding: var(--sp-3) var(--sp-4);
      border-left: 3px solid var(--color-accent);
      border-radius: var(--r-xs);
      background: var(--color-surface-soft);
    }
    .li {
      display: flex;
      gap: var(--sp-2);
      margin-bottom: var(--sp-1);
    }
    .marker {
      flex: none;
      min-width: 1.2em;
      color: var(--color-text-faint);
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    th,
    td {
      padding: var(--sp-2);
      border-bottom: 1px solid var(--color-border);
      text-align: left;
      vertical-align: top;
      overflow-wrap: normal;
    }
    th {
      color: var(--color-text-strong);
      font-weight: var(--fw-semibold);
      background: var(--color-surface-soft);
    }
    hr {
      margin: var(--sp-5) 0;
      border: 0;
      border-top: 1px solid var(--color-border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkdownComponent {
  readonly source = input.required<string>();
  protected readonly blocks = computed(() => parseMarkdown(this.source()));
}
