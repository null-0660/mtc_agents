import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input } from '@angular/core';
import { gsap, reducedMotion, ScrollTrigger } from '../../shared/motion/motion';

/** Что команда агентов делает — без лозунгов, просто задачи. */
const WORDS = [
  'Проверка качества данных',
  'Подключение источников',
  'Улучшение моделей',
  'Автотесты',
  'Код в GitHub',
  'Отчёт по каждой задаче',
];

/**
 * Бегущая строка с тем, что делает команда агентов. Скорость и направление зависят от прокрутки:
 * крутите быстрее — строка разгоняется и наклоняется, крутите вверх — едет обратно.
 */
@Component({
  selector: 'app-marquee',
  template: `
    <div class="track">
      @for (copy of [0, 1]; track copy) {
        <div class="row" [attr.aria-hidden]="copy === 1">
          @for (w of words; track w) {
            <span class="word">{{ w }}</span>
            <span class="star" aria-hidden="true">✦</span>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      overflow: hidden;
      padding: var(--sp-6) 0;
      border-block: 1px solid var(--color-border);
      user-select: none;
    }
    .track {
      display: flex;
      width: max-content;
      will-change: transform;
    }
    .row {
      display: flex;
      align-items: center;
      flex-shrink: 0;
    }
    .word {
      padding: 0 var(--sp-6);
      color: var(--color-text-muted);
      font-size: var(--fs-2xl);
      font-weight: var(--fw-medium);
      letter-spacing: -0.01em;
      line-height: 1;
      white-space: nowrap;
    }
    .star {
      color: var(--c-mauve);
      font-size: var(--fs-lg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarqueeComponent {
  /** Направление по умолчанию: 1 — влево, -1 — вправо. */
  readonly direction = input<1 | -1>(1);
  protected readonly words = WORDS;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      ctx = gsap.context(() => {
        const track = host.querySelector('.track')!;
        const dir = this.direction();
        const loop = gsap.fromTo(
          track,
          { xPercent: dir === 1 ? 0 : -50 },
          { xPercent: dir === 1 ? -50 : 0, duration: 50, ease: 'none', repeat: -1 },
        );
        const skew = gsap.quickTo(track, 'skewX', { duration: 0.4, ease: 'power3.out' });
        const unskew = gsap.delayedCall(0.15, () => skew(0)).pause();

        ScrollTrigger.create({
          trigger: host,
          start: 'top bottom',
          end: 'bottom top',
          onUpdate: (self) => {
            const v = self.getVelocity();
            const boost = Math.min(Math.abs(v) / 120, 12);
            loop.timeScale(self.direction * (1 + boost));
            skew(gsap.utils.clamp(-6, 6, (v / 400) * -dir));
            unskew.restart(true);
            // Отпустили колесо — строка плавно возвращается к обычной скорости, но в последнем направлении.
            gsap.to(loop, { timeScale: self.direction, duration: 1.2, ease: 'power2.out', overwrite: true, delay: 0.1 });
          },
        });
      }, host);
    });

    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }
}
