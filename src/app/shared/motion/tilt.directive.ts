import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { gsap, reducedMotion } from './motion';

/** Карточка наклоняется в 3D к курсору и плавно возвращается. Только для мыши. */
@Directive({ selector: '[appTilt]' })
export class TiltDirective {
  /** Максимальный наклон, градусы. */
  readonly appTilt = input<number | ''>('');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      if (reducedMotion() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      const rx = gsap.quickTo(host, 'rotationX', { duration: 0.6, ease: 'power3.out' });
      const ry = gsap.quickTo(host, 'rotationY', { duration: 0.6, ease: 'power3.out' });
      const max = () => Number(this.appTilt() || 8);

      // Перспективу ставим на входе: появление (appReveal) после себя сбрасывает transform.
      const enter = () => gsap.set(host, { transformPerspective: 900 });
      const move = (e: PointerEvent) => {
        const r = host.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        rx(-py * max() * 2);
        ry(px * max() * 2);
      };
      const leave = () => {
        rx(0);
        ry(0);
      };
      host.addEventListener('pointerenter', enter);
      host.addEventListener('pointermove', move);
      host.addEventListener('pointerleave', leave);
      destroyRef.onDestroy(() => {
        host.removeEventListener('pointerenter', enter);
        host.removeEventListener('pointermove', move);
        host.removeEventListener('pointerleave', leave);
        gsap.killTweensOf(host);
      });
    });
  }
}
