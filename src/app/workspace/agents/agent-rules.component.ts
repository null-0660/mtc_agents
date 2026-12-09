import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AGENT_RULES } from '../../core/data/playbooks';

/** Правила цикла агента — как их проверяет код агентов (agents/README.md, ветка LLM). */
@Component({
  selector: 'app-agent-rules',
  template: `
    <section class="card rules" aria-labelledby="rules-title">
      <h2 id="rules-title" class="card__title">Правила цикла агента</h2>
      <p class="card__subtitle">Задача → база знаний → план → код → тесты → коммит → отчёт → «Готово к проверке»</p>
      <ul>
        @for (r of rules; track r) {
          <li>{{ r }}</li>
        }
      </ul>
    </section>
  `,
  styles: `
    .rules {
      margin-top: var(--sp-6);
      padding: var(--sp-5);
    }
    ul {
      margin-top: var(--sp-3);
      padding-left: var(--sp-5);
      line-height: var(--lh-relaxed);
    }
    li + li {
      margin-top: var(--sp-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentRulesComponent {
  protected readonly rules = AGENT_RULES;
}
