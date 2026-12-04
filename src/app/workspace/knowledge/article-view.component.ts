import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KNOWLEDGE_CATEGORY_LABEL, KnowledgeArticle } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

type Block =
  | { kind: 'h'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'ul'; items: string[] };

/** Статья: body — массив строк («## » — подзаголовок, «- » — пункт, «`» — код). */
@Component({
  selector: 'app-article-view',
  imports: [AgentNamePipe, StampPipe],
  template: `
    <article class="card">
      <span class="eyebrow">{{ labels[article().category] }} · обновлено {{ article().updatedAt | stamp }}</span>
      <h2 class="title">{{ article().title }}</h2>
      <p class="summary">{{ article().summary }}</p>
      <div class="meta">
        <span class="muted">Читают:</span>
        @for (a of article().usedBy; track a) {
          <span class="chip chip--outline">{{ a | agentName }}</span>
        }
        @for (t of article().tags; track t) {
          <span class="tag">#{{ t }}</span>
        }
      </div>
      <div class="body">
        @for (b of blocks(); track $index) {
          @switch (b.kind) {
            @case ('h') { <h3>{{ b.text }}</h3> }
            @case ('code') { <pre><code>{{ b.text }}</code></pre> }
            @case ('ul') {
              <ul>
                @for (i of b.items; track $index) { <li>{{ i }}</li> }
              </ul>
            }
            @default { <p>{{ b.text }}</p> }
          }
        }
      </div>
    </article>
  `,
  styles: `
    .title {
      margin-top: var(--sp-2);
      font-size: var(--fs-2xl);
    }
    .summary {
      margin-top: var(--sp-2);
      color: var(--color-text-strong);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-2);
      margin: var(--sp-4) 0;
      padding-bottom: var(--sp-4);
      border-bottom: 1px solid var(--color-border);
      font-size: var(--fs-sm);
    }
    .tag {
      color: var(--color-text-faint);
      font-size: var(--fs-xs);
    }
    .body {
      line-height: var(--lh-relaxed);
    }
    .body h3 {
      margin: var(--sp-5) 0 var(--sp-2);
      font-size: var(--fs-lg);
    }
    .body p,
    .body ul {
      margin: 0 0 var(--sp-3);
    }
    .body ul {
      padding-left: var(--sp-5);
    }
    pre {
      margin: 0 0 var(--sp-3);
      padding: var(--sp-3) var(--sp-4);
      border-radius: var(--r-sm);
      background: var(--color-surface-soft);
      font-size: var(--fs-sm);
      overflow-x: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleViewComponent {
  readonly article = input.required<KnowledgeArticle>();
  protected readonly labels = KNOWLEDGE_CATEGORY_LABEL;

  protected readonly blocks = computed<Block[]>(() => {
    const out: Block[] = [];
    for (const line of this.article().body) {
      if (line.startsWith('## ')) out.push({ kind: 'h', text: line.slice(3) });
      else if (line.startsWith('`')) out.push({ kind: 'code', text: line.replace(/^`+|`+$/g, '') });
      else if (line.startsWith('- ')) {
        const last = out[out.length - 1];
        if (last?.kind === 'ul') last.items.push(line.slice(2));
        else out.push({ kind: 'ul', items: [line.slice(2)] });
      } else out.push({ kind: 'p', text: line });
    }
    return out;
  });
}
