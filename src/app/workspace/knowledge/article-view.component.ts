import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MarkdownComponent } from '../../shared/markdown/markdown.component';
import { KNOWLEDGE_CATEGORY_LABEL, KnowledgeArticle } from '../../core/models';
import { AgentNamePipe, StampPipe } from '../../shared/pipes';

/** Статья базы знаний: метаданные + Markdown из knowledge_base/ как есть. */
@Component({
  selector: 'app-article-view',
  imports: [AgentNamePipe, StampPipe, MarkdownComponent],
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
      <app-markdown class="body" [source]="source()" />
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArticleViewComponent {
  readonly article = input.required<KnowledgeArticle>();
  protected readonly labels = KNOWLEDGE_CATEGORY_LABEL;

  protected readonly source = computed(() => this.article().body.join('\n'));
}
