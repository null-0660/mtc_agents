import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { gsap, MOTION, reducedMotion } from './motion';

/**
 * Появление блока при прокрутке: дети (или элементы по селектору) выезжают снизу по очереди.
 * Срабатывает один раз; при уничтожении всё откатывается.
 *
 *   <div appReveal>…</div>                 — анимируются прямые дети
 *   <div appReveal=".card">…</div>         — анимируются .card внутри
 */
@Directive({ selector: '[appReveal]' })
export class RevealDirective {
  /** CSS-селектор целей внутри хоста; пусто — прямые дети. */
  readonly appReveal = input('');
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
          y: MOTION.shift,
          autoAlpha: 0,
          duration: MOTION.duration,
          ease: MOTION.ease,
          stagger: MOTION.stagger,
          delay: this.revealDelay(),
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: this.revealNow() ? undefined : { trigger: host, start: 'top 85%', once: true },
        });
      }, host);
    });

    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }
}
