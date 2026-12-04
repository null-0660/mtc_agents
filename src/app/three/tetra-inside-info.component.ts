import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AgentApi } from '../core/api/agent.api';
import { CLEAR, countUp, gsap, reducedMotion } from '../shared/motion/motion';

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
        @for (step of cycle; track step) {
          <li class="cycle__step">{{ step }}</li>
        }
      </ol>
    </section>

    <dl class="stats">
      @for (st of stats(); track st.label) {
        <div class="stat">
          <dt>{{ st.label }}</dt>
          <dd><span class="num">{{ st.value }}</span><small>{{ st.note }}</small></dd>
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
      will-change: transform;
      padding: var(--sp-6);
      border: 1px solid var(--color-border);
      border-radius: var(--r-xl);
      background: var(--color-bg-glass);
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(10px);
    }

    .story {
      grid-column: 1;
    }

    .stats {
      grid-column: 3;
      display: grid;
      gap: var(--sp-4);
      margin: 0;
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

      &::before {
        content: counter(step) ' ';
        color: var(--c-mauve);
      }
    }

    .stat {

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

  `,
})
export class TetraInsideInfoComponent {
  readonly closed = output<void>();
  protected readonly cycle = CYCLE;
  private readonly metrics = toSignal(inject(AgentApi).metrics());

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;
    afterNextRender(() => {
      if (reducedMotion()) return;
      ctx = gsap.context(() => this.intro(host), host);
    });
    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }

  /** Карточки «влетают» с боков в перспективе, шаги цикла выскакивают по очереди, цифры досчитываются. */
  private intro(host: HTMLElement): void {
    const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 1.3, clearProps: CLEAR }, delay: 0.15 });
    tl.from('.story', { x: -160, rotationY: 35, transformPerspective: 1000, autoAlpha: 0, filter: 'blur(12px)' })
      .from('.stats', { x: 160, rotationY: -35, transformPerspective: 1000, autoAlpha: 0, filter: 'blur(12px)' }, '<0.1')
      .from('.story > :not(.cycle)', { y: 24, autoAlpha: 0, stagger: 0.08, duration: 0.9 }, '<0.3')
      .from('.cycle__step', { scale: 0.4, y: 16, autoAlpha: 0, stagger: 0.06, ease: 'back.out(2.2)', duration: 0.7 }, '<0.2')
      .from('.stat', { x: 40, autoAlpha: 0, stagger: 0.1, duration: 0.9 }, '<')
      .from('.close', { scale: 0, rotation: -180, ease: 'back.out(2)', duration: 0.8 }, '<')
      .from('.hint', { y: 20, autoAlpha: 0, duration: 0.8 }, '-=0.4');

    // Меняем сам текстовый узел, который ведёт Angular, — обновления метрик не теряются.
    host.querySelectorAll<HTMLElement>('.stat .num').forEach((el, i) => {
      const node = el.firstChild;
      if (!(node instanceof Text)) return;
      const text = node.data;
      node.data = text.replace(/\d+/g, '0');
      tl.add(() => void countUp(text, (v) => (node.data = v), [], 1.4), 0.5 + i * 0.1);
    });
  }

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
