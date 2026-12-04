import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { of, switchMap } from 'rxjs';
import { KnowledgeApi } from '../../core/api';
import { KNOWLEDGE_CATEGORY_LABEL, KnowledgeCategory } from '../../core/models';
import { ArticleViewComponent } from './article-view.component';

type Filter = KnowledgeCategory | 'all';

/** База знаний: список статей с поиском и категориями + просмотр статьи по :slug. */
@Component({
  selector: 'app-knowledge-page',
  imports: [RouterLink, ArticleViewComponent],
  templateUrl: './knowledge.page.html',
  styleUrl: './knowledge.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KnowledgePage {
  readonly slug = input<string>();

  private readonly api = inject(KnowledgeApi);

  protected readonly labels = KNOWLEDGE_CATEGORY_LABEL;
  protected readonly categories = Object.keys(KNOWLEDGE_CATEGORY_LABEL) as KnowledgeCategory[];
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');

  private readonly all = toSignal(this.api.list(), { initialValue: [] });

  protected readonly articles = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.all().filter(
      (a) =>
        (f === 'all' || a.category === f) &&
        (!q || `${a.title} ${a.summary} ${a.tags.join(' ')}`.toLowerCase().includes(q)),
    );
  });

  protected readonly article = toSignal(
    toObservable(this.slug).pipe(switchMap((s) => (s ? this.api.get(s) : of(undefined)))),
  );
}
