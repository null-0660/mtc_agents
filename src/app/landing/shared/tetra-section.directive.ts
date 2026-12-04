import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { TetraController } from '../../three/tetra-controller.service';
import { TetraPoseName } from '../../three/tetra-poses';

/**
 * Секция лендинга, которая при прокрутке «забирает» тетраэдр в свою позу:
 * <section appTetraSection="cta">. Переход — плавный, сцена сама сглаживает.
 */
@Directive({ selector: '[appTetraSection]' })
export class TetraSectionDirective {
  readonly appTetraSection = input.required<TetraPoseName>();

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const ctrl = inject(TetraController);
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const io = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) ctrl.pose.set(this.appTetraSection());
        },
        { rootMargin: '-45% 0px -45% 0px' }, // срабатывает, когда секция пересекает середину экрана
      );
      io.observe(el);
      destroyRef.onDestroy(() => io.disconnect());
    });
  }
}
