import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { gsap, reducedMotion, SplitText } from './motion';

/**
 * Текст «проявляется» словами по мере прокрутки: сначала бледный, слова темнеют вслед за скроллом.
 * Только для статичного текста.
 */
@Directive({ selector: '[appScrubText]' })
export class ScrubTextDirective {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let split: SplitText | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      split = SplitText.create(host, {
        type: 'words',
        autoSplit: true,
        onSplit: (self) =>
          gsap.fromTo(
            self.words,
            { opacity: 0.18 },
            {
              opacity: 1,
              ease: 'none',
              stagger: 0.1,
              scrollTrigger: { trigger: host, start: 'top 85%', end: 'bottom 50%', scrub: 0.5 },
            },
          ),
      });
    });

    inject(DestroyRef).onDestroy(() => split?.revert());
  }
}
