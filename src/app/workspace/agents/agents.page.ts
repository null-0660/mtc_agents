import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AgentApi } from '../../core/api';
import { MinutesPipe, PercentPipe } from '../../shared/pipes';
import { AgentRulesComponent } from './agent-rules.component';

/** Orchestrator + 3 агента: статус (свободен / работает), задачи, успешность. */
@Component({
  selector: 'app-agents-page',
  imports: [RouterLink, PercentPipe, MinutesPipe, AgentRulesComponent],
  template: `
    <p class="lead">Orchestrator читает задачу и выбирает исполнителя. Успешность — доля задач, принятых с первой попытки (цель ≥ 80%).</p>
    <div class="grid">
      @for (a of agents(); track a.id) {
        <article class="card agent" [style.--agent]="'var(' + a.colorVar + ')'">
          <header class="agent__head">
            <span class="dot" aria-hidden="true"></span>
            <div>
              <h3 class="agent__name">{{ a.name }}</h3>
              <p class="agent__role">{{ a.role }}</p>
            </div>
            <span class="state" [class.state--busy]="a.state === 'working'">
              {{ a.state === 'working' ? 'работает' : 'свободен' }}
            </span>
          </header>
          <p class="agent__desc">{{ a.description }}</p>
          <div class="skills">
            @for (s of a.skills; track s) {
              <span class="chip chip--outline">{{ s }}</span>
            }
          </div>
          <dl class="stats">
            <div><dt>Задач</dt><dd>{{ a.tasksTotal }}</dd></div>
            <div><dt>Принято</dt><dd>{{ a.tasksAccepted }}</dd></div>
            <div><dt>Успешность</dt><dd>{{ a.id === 'orchestrator' ? '—' : (a.successRate | percent) }}</dd></div>
            <div><dt>Среднее время</dt><dd>{{ a.avgDurationMin | minutes }}</dd></div>
          </dl>
          @if (a.id !== 'orchestrator') {
            <div class="progress" [attr.aria-label]="'Успешность ' + a.name">
              <div class="progress__bar" [style.width.%]="a.successRate * 100" [style.background]="'var(' + a.colorVar + ')'"></div>
            </div>
          }
          @if (a.currentTaskId) {
            <a class="current" [routerLink]="['/workspace/task', a.currentTaskId]">Сейчас: {{ a.currentTaskId }} →</a>
          }
        </article>
      }
    </div>
    <app-agent-rules />
  `,
  styles: `
    :host {
      display: block;
      max-width: var(--content-max);
      padding: var(--sp-6) var(--sp-8) var(--sp-10);
    }
    .lead {
      max-width: 720px;
      margin-bottom: var(--sp-5);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-4);
    }
    .agent {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      border-top: 3px solid var(--agent);
    }
    .agent__head {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
    }
    .dot {
      width: 14px;
      height: 14px;
      border: 1px solid var(--agent-dot-ring);
      border-radius: var(--r-pill);
      background: var(--agent);
    }
    .agent__name {
      font-size: var(--fs-lg);
    }
    .agent__role {
      color: var(--color-text-muted);
      font-size: var(--fs-sm);
    }
    .state {
      margin-left: auto;
      padding: var(--sp-1) var(--sp-3);
      border-radius: var(--r-pill);
      background: var(--color-surface-soft);
      color: var(--color-text-muted);
      font-size: var(--fs-xs);
    }
    .state--busy {
      background: var(--color-surface-accent);
      color: var(--color-text-strong);
    }
    .state--busy::before {
      content: '● ';
      animation: pulse 1s ease-in-out infinite;
    }
    .agent__desc {
      line-height: var(--lh-relaxed);
    }
    .skills {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--sp-2);
      margin: 0;
    }
    dt {
      color: var(--color-text-faint);
      font-size: var(--fs-2xs);
      text-transform: uppercase;
      letter-spacing: var(--ls-caps);
    }
    dd {
      margin: 0;
      color: var(--color-text-strong);
      font-size: var(--fs-lg);
      font-weight: var(--fw-semibold);
    }
    .current {
      font-size: var(--fs-sm);
      text-decoration: underline;
    }
    @media (max-width: 900px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 640px) {
      :host {
        padding: var(--sp-4);
      }
      .stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentsPage {
  protected readonly agents = toSignal(inject(AgentApi).statuses(), { initialValue: [] });
}
