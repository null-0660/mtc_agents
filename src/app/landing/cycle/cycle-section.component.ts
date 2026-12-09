import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject } from '@angular/core';
import { gsap, reducedMotion, ScrollTrigger } from '../../shared/motion/motion';
import { SplitDirective } from '../../shared/motion/split.directive';
import { TetraSectionDirective } from '../shared/tetra-section.directive';

interface CycleStep {
  title: string;
  text: string;
}

/** Что агент делает сам — от задачи до проверки человеком. */
const STEPS: CycleStep[] = [
  { title: 'Задача', text: 'Задача приходит с доски GitHub Issues или из чата. Orchestrator выбирает агента по метке quality / de / ml, без метки — через LLM.' },
  { title: 'База знаний', text: 'Агент ищет в базе знаний команды: источники, схемы таблиц, правила качества, витрины, ML-модели.' },
  { title: 'План', text: 'Сначала план, спецификация и критерии готовности. Без плана писать файлы и запускать код нельзя.' },
  { title: 'Код', text: 'Пишет Python под задачу — файл из строки «Результат».' },
  { title: 'Тесты', text: 'Гоняет pytest из строки «Проверка» и исправляет код. tests/ менять нельзя; после 3 упавших прогонов — к человеку за помощью.' },
  { title: 'GitHub', text: 'Сохраняет код в отдельную ветку agent/<задача> — каждое изменение можно посмотреть.' },
  { title: 'Отчёт', text: 'Пишет отчёт и лог шагов: что сделано, какие критерии выполнены, как изменились метрики.' },
  { title: 'Проверка', text: 'Ставит статус «Готово к проверке». Человек принимает или возвращает на доработку.' },
];

/**
 * «Цикл агента»: на десктопе секция закрепляется, а карточки шагов едут горизонтально
 * вслед за прокруткой. На мобильных — обычный вертикальный список с появлением.
 */
@Component({
  selector: 'app-cycle-section',
  imports: [SplitDirective, TetraSectionDirective],
  template: `
    <div class="pin" appTetraSection="cycle">
      <header class="head">
        <p class="eyebrow">Цикл агента</p>
        <h2 class="title" appSplit>Агент ведёт задачу от плана до отчёта</h2>
        <p class="lead">Вы ставите задачу и принимаете результат. Всё, что между, агент делает сам.</p>
      </header>

      <ol class="track">
        @for (s of steps; track s.title; let i = $index) {
          <li class="card">
            <span class="card__num" aria-hidden="true">{{ i + 1 < 10 ? '0' + (i + 1) : i + 1 }}</span>
            <h3 class="card__title">{{ s.title }}</h3>
            <p class="card__text">{{ s.text }}</p>
          </li>
        }
      </ol>

      <div class="progress" aria-hidden="true"><span class="progress__bar"></span></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .pin {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: var(--sp-10);
      min-height: 100dvh;
      padding: calc(var(--landing-header-h) + var(--sp-8)) 0 var(--sp-10);
      overflow: hidden;
    }
    .head {
      padding: 0 var(--landing-gutter);
    }
    .title {
      max-width: 820px;
      margin-top: var(--sp-2);
      font-size: var(--fs-4xl);
      line-height: var(--lh-tight);
      letter-spacing: -0.02em;
    }
    .lead {
      max-width: 620px;
      margin-top: var(--sp-3);
      color: var(--color-text);
      font-size: var(--fs-lg);
      line-height: var(--lh-relaxed);
    }
    .track {
      display: flex;
      gap: var(--sp-6);
      width: max-content;
      margin: 0;
      padding: 0 var(--landing-gutter);
      list-style: none;
      will-change: transform;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      width: 340px;
      min-height: 360px;
      padding: var(--sp-8);
      border: 1px solid var(--color-border);
      border-radius: var(--r-xl);
      background: var(--color-bg-glass);
      box-shadow: var(--shadow-md);
      backdrop-filter: blur(10px);
    }
    .card__num {
      margin-bottom: auto;
      color: transparent;
      -webkit-text-stroke: 1.5px var(--c-mauve);
      font-size: var(--fs-display);
      font-weight: var(--fw-semibold);
      line-height: 1;
      letter-spacing: -0.04em;
    }
    .card__title {
      color: var(--color-text-strong);
      font-size: var(--fs-2xl);
      font-weight: var(--fw-semibold);
    }
    .card__text {
      color: var(--color-text);
      font-size: var(--fs-base);
      line-height: var(--lh-relaxed);
    }
    .progress {
      height: 2px;
      margin: 0 var(--landing-gutter);
      background: var(--color-border);
      border-radius: var(--r-pill);
      overflow: hidden;
    }
    .progress__bar {
      display: block;
      height: 100%;
      background: var(--c-ink-700);
      transform: scaleX(0);
      transform-origin: left;
    }
    @media (max-width: 899px) {
      .pin {
        min-height: 0;
        gap: var(--sp-6);
      }
      .title {
        font-size: var(--fs-3xl);
      }
      .track {
        flex-direction: column;
        width: auto;
      }
      .card {
        width: auto;
        min-height: 0;
        padding: var(--sp-6);
      }
      .card__num {
        font-size: var(--fs-4xl);
        margin-bottom: var(--sp-2);
      }
      .progress {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CycleSectionComponent {
  protected readonly steps = STEPS;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let mm: gsap.MatchMedia | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      mm = gsap.matchMedia(host);
      const pin = host.querySelector<HTMLElement>('.pin')!;
      const track = host.querySelector<HTMLElement>('.track')!;

      // Десктоп: закрепляем секцию, карточки едут влево вместе с прокруткой.
      mm.add('(min-width: 900px)', () => {
        const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
        const scroll = gsap.to(track, {
          x: () => -distance(),
          ease: 'none',
          scrollTrigger: {
            trigger: pin,
            start: 'top top',
            end: () => '+=' + distance(),
            pin: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        });
        gsap.to('.progress__bar', {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: { trigger: pin, start: 'top top', end: () => '+=' + distance(), scrub: true },
        });
        // Каждая карточка «встаёт» из наклона, когда въезжает в кадр.
        gsap.utils.toArray<HTMLElement>('.card').forEach((card) => {
          gsap.from(card, {
            rotationY: -35,
            rotationZ: 4,
            y: 60,
            autoAlpha: 0.2,
            transformPerspective: 1000,
            transformOrigin: 'left center',
            ease: 'power2.out',
            scrollTrigger: {
              trigger: card,
              containerAnimation: scroll,
              start: 'left 100%',
              end: 'left 60%',
              scrub: true,
            },
          });
        });
      });

      // Мобильные: обычное появление карточек снизу.
      mm.add('(max-width: 899px)', () => {
        gsap.utils.toArray<HTMLElement>('.card').forEach((card) => {
          gsap.from(card, {
            y: 60,
            autoAlpha: 0,
            duration: 1,
            ease: 'expo.out',
            scrollTrigger: { trigger: card, start: 'top 88%', once: true },
          });
        });
      });

      // Закрепление меняет высоту страницы — пересчитываем остальные триггеры.
      requestAnimationFrame(() => ScrollTrigger.refresh());
    });

    inject(DestroyRef).onDestroy(() => mm?.revert());
  }
}
