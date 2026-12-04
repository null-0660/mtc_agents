import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AgentApi } from '../core/api/agent.api';

interface Stat {
  label: string;
  value: string;
  note: string;
}

/** Цели проекта — показываем, пока задач в сессии нет. */
const GOALS: Stat[] = [
  { label: 'Цель успешности', value: '≥ 80%', note: 'задач принято' },
  { label: 'Контрольных задач', value: '15', note: 'по 5 на агента' },
  { label: 'Тестов на задачу', value: '6', note: 'агент гоняет сам' },
  { label: 'Агентов', value: '3', note: '+ Orchestrator' },
];

/** Цикл агента — то, что он делает сам, без человека. */
const CYCLE = ['Задача', 'База знаний', 'План', 'Код', 'Тесты', 'GitHub', 'Отчёт', 'Проверка'];

/**
 * Инфо внутри тетраэдра: что такое «единый интеллект» и ключевые цифры.
 * Карточки не ловят указатель — атом за ними можно вращать; ловит только кнопка «×».
 */
@Component({
  selector: 'app-tetra-inside-info',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="story">
      <p class="eyebrow">Внутри TRINITY</p>
      <h2 class="title">Единый интеллект</h2>
      <p class="text">
        В центре — Orchestrator. Он читает задачу и отдаёт её одному из трёх агентов. Агент сам проходит весь
        путь, человек только принимает результат.
      </p>
      <ol class="cycle">
        @for (step of cycle; track step; let i = $index) {
          <li class="cycle__step" [style.--i]="i">{{ step }}</li>
        }
      </ol>
    </section>

    <dl class="stats">
      @for (st of stats(); track st.label; let i = $index) {
        <div class="stat" [style.--i]="i">
          <dt>{{ st.label }}</dt>
          <dd>{{ st.value }}<small>{{ st.note }}</small></dd>
        </div>
      }
    </dl>

    <button type="button" class="close" aria-label="Выйти из тетраэдра" (click)="closed.emit()">×</button>

    <p class="hint">
      Перетащите — вращать · клик — импульс и новая форма · колесо — масштаб ·
      <b>Esc</b>, <b>пробел</b> или двойной клик — выйти
    </p>
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: grid;
      grid-template-columns: minmax(0, 380px) 1fr minmax(0, 300px);
      grid-template-rows: 1fr auto;
      align-items: center;
      gap: var(--sp-8);
      padding: calc(var(--sp-16) + var(--sp-4)) var(--sp-12) var(--sp-8);
      pointer-events: none;
      color: var(--color-text);
      opacity: clamp(0, calc((var(--inside, 1) - 0.35) / 0.55), 1);
    }

    .close {
      position: absolute;
      top: calc(var(--sp-16) + var(--sp-2));
      right: var(--sp-8);
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 1px solid var(--color-border);
      border-radius: var(--r-pill);
      background: var(--color-bg-glass);
      color: var(--c-ink-700);
      font-size: var(--fs-xl);
      line-height: 1;
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(10px);
      cursor: pointer;
      pointer-events: auto;
      transition:
        transform var(--dur-fast) var(--ease-out),
        background var(--dur-fast) var(--ease-out);
      animation: rise 500ms var(--ease-out) 200ms both;

      &:hover {
        transform: scale(1.06);
        background: var(--color-surface);
      }
      &:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
    }

    .story,
    .stats {
      padding: var(--sp-6);
      border: 1px solid var(--color-border);
      border-radius: var(--r-xl);
      background: var(--color-bg-glass);
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(10px);
      animation: rise 700ms var(--ease-out) both;
    }

    .story {
      grid-column: 1;
    }

    .stats {
      grid-column: 3;
      display: grid;
      gap: var(--sp-4);
      margin: 0;
      animation-delay: 120ms;
    }

    .eyebrow {
      margin: 0 0 var(--sp-2);
      color: var(--c-mauve);
      font-size: var(--fs-sm);
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .title {
      margin: 0 0 var(--sp-3);
      font-size: var(--fs-2xl);
      font-weight: 600;
      color: var(--c-ink-900);
    }

    .text {
      margin: 0 0 var(--sp-5);
      color: var(--c-ink-600);
      font-size: var(--fs-base);
      line-height: 1.55;
    }

    .cycle {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      margin: 0;
      padding: 0;
      list-style: none;
      counter-reset: step;
    }

    .cycle__step {
      counter-increment: step;
      padding: var(--sp-1) var(--sp-3);
      border-radius: var(--r-pill);
      background: var(--c-sand);
      color: var(--c-ink-700);
      font-size: var(--fs-sm);
      animation: rise 500ms var(--ease-out) both;
      animation-delay: calc(300ms + var(--i) * 70ms);

      &::before {
        content: counter(step) ' ';
        color: var(--c-mauve);
      }
    }

    .stat {
      animation: rise 500ms var(--ease-out) both;
      animation-delay: calc(250ms + var(--i) * 90ms);

      dt {
        color: var(--c-ink-400);
        font-size: var(--fs-sm);
      }

      dd {
        margin: var(--sp-1) 0 0;
        color: var(--c-ink-900);
        font-size: var(--fs-2xl);
        font-weight: 600;
        line-height: 1.1;
      }

      small {
        margin-left: var(--sp-2);
        color: var(--c-ink-400);
        font-size: var(--fs-sm);
        font-weight: 400;
      }
    }

    .hint {
      grid-column: 1 / -1;
      justify-self: center;
      margin: 0;
      text-align: center;
      b {
        color: var(--c-ink-700);
        font-weight: 500;
      }
      color: var(--c-ink-400);
      font-size: var(--fs-sm);
      animation: rise 600ms var(--ease-out) 600ms both;
    }

    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }

    @media (max-width: 900px) {
      :host {
        grid-template-columns: 1fr;
        grid-template-rows: auto 1fr auto auto;
        align-items: start;
        gap: var(--sp-4);
        padding: var(--sp-6) var(--sp-4);
      }
      .story,
      .stats {
        grid-column: 1;
        padding: var(--sp-4);
      }
      .stats {
        grid-row: 3;
        grid-template-columns: 1fr 1fr;
      }
      .title {
        font-size: var(--fs-xl);
      }
      .close {
        top: var(--sp-4);
        right: var(--sp-4);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      * {
        animation: none !important;
      }
    }
  `,
})
export class TetraInsideInfoComponent {
  readonly closed = output<void>();
  protected readonly cycle = CYCLE;
  private readonly metrics = toSignal(inject(AgentApi).metrics());

  /** Если сессии ещё нет (лендинг) — показываем цели проекта, иначе живые цифры. */
  protected readonly stats = computed<Stat[]>(() => {
    const m = this.metrics();
    if (!m || !m.total) return GOALS;
    return [
      { label: 'Успешно с первой попытки', value: `${Math.round(m.successRate * 100)}%`, note: `цель ≥ ${Math.round(m.successTarget * 100)}%` },
      { label: 'Задач', value: String(m.total), note: `принято ${m.accepted}` },
      { label: 'Агент против человека', value: `${Math.round(m.avgAgentMin)}`, note: `мин vs ${Math.round(m.avgHumanMin)} мин` },
      { label: 'Тесты прошли', value: String(m.testsPassed), note: `из ${m.testsTotal}` },
    ];
  });
}
