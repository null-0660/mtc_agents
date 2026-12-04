import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { CLEAR, gsap, MOTION, reducedMotion } from './motion';

/** Как элементы появляются. */
export type RevealFx = 'up' | 'left' | 'right' | 'zoom';

const FROM: Record<RevealFx, gsap.TweenVars> = {
  up: { y: MOTION.shift, scale: 0.96, filter: 'blur(10px)' },
  left: { x: -MOTION.shift * 1.5, rotationY: 18, filter: 'blur(10px)' },
  right: { x: MOTION.shift * 1.5, rotationY: -18, filter: 'blur(10px)' },
  zoom: { scale: 0.82, y: MOTION.shift / 2, filter: 'blur(14px)' },
};

/**
 * Появление блока при прокрутке: дети (или элементы по селектору) по очереди выезжают,
 * проявляются и «фокусируются» из размытия. Срабатывает один раз; при уничтожении всё откатывается.
 *
 *   <div appReveal>…</div>                       — прямые дети, снизу
 *   <div appReveal=".card" revealFx="zoom">…</div> — .card внутри, с приближением
 */
@Directive({ selector: '[appReveal]' })
export class RevealDirective {
  /** CSS-селектор целей внутри хоста; пусто — прямые дети. */
  readonly appReveal = input('');
  readonly revealFx = input<RevealFx>('up');
  /** Задержка, сек. */
  readonly revealDelay = input(0);
  /** Сразу при появлении на странице, без ожидания прокрутки (для первого экрана). */
  readonly revealNow = input(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      ctx = gsap.context(() => {
        const sel = this.appReveal();
        const targets = sel ? host.querySelectorAll(sel) : host.children;
        if (!targets.length) return;
        gsap.from(targets, {
          ...FROM[this.revealFx()],
          autoAlpha: 0,
          transformPerspective: 900,
          duration: MOTION.duration,
          ease: MOTION.ease,
          stagger: MOTION.stagger,
          delay: this.revealDelay(),
          clearProps: CLEAR,
          scrollTrigger: this.revealNow() ? undefined : { trigger: host, start: 'top 82%', once: true },
        });
      }, host);
    });

    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }
}
