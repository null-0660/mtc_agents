import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { gsap, reducedMotion } from './motion';

/** «Магнитный» элемент: тянется за курсором, отпускается с упругой отдачей. Только для мыши. */
@Directive({ selector: '[appMagnetic]' })
export class MagneticDirective {
  /** Насколько сильно тянется (доля от смещения курсора). */
  readonly appMagnetic = input<number | ''>('');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      if (reducedMotion() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      if (getComputedStyle(host).display === 'inline') host.style.display = 'inline-block';

      const xTo = gsap.quickTo(host, 'x', { duration: 0.5, ease: 'power3.out' });
      const yTo = gsap.quickTo(host, 'y', { duration: 0.5, ease: 'power3.out' });
      const strength = () => Number(this.appMagnetic() || 0.35);

      const move = (e: PointerEvent) => {
        const r = host.getBoundingClientRect();
        xTo((e.clientX - (r.left + r.width / 2)) * strength());
        yTo((e.clientY - (r.top + r.height / 2)) * strength());
      };
      const leave = () => {
        gsap.to(host, { x: 0, y: 0, duration: 1, ease: 'elastic.out(1, 0.35)', overwrite: true });
      };
      host.addEventListener('pointermove', move);
      host.addEventListener('pointerleave', leave);
      destroyRef.onDestroy(() => {
        host.removeEventListener('pointermove', move);
        host.removeEventListener('pointerleave', leave);
        gsap.killTweensOf(host);
      });
    });
  }
}
