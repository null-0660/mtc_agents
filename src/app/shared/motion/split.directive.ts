import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { gsap, reducedMotion, SplitText } from './motion';

/**
 * Заголовок «собирается» при прокрутке: слова (или буквы) выезжают снизу из-под маски строки.
 * Только для статичного текста — SplitText переписывает DOM внутри элемента.
 *
 *   <h2 appSplit>…</h2>              — по словам
 *   <h2 appSplit="chars">…</h2>      — по буквам
 */
@Directive({ selector: '[appSplit]' })
export class SplitDirective {
  readonly appSplit = input<'words' | 'chars' | ''>('');
  readonly splitDelay = input(0);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let split: SplitText | undefined;

    afterNextRender(() => {
      if (reducedMotion()) return;
      const byChars = this.appSplit() === 'chars';
      split = SplitText.create(host, {
        type: byChars ? 'lines,words,chars' : 'lines,words',
        mask: 'lines',
        autoSplit: true,
        onSplit: (self) =>
          gsap.from(byChars ? self.chars : self.words, {
            yPercent: 120,
            rotate: byChars ? 0 : 4,
            autoAlpha: 0,
            duration: 1.1,
            ease: 'expo.out',
            stagger: byChars ? 0.025 : 0.06,
            delay: this.splitDelay(),
            scrollTrigger: { trigger: host, start: 'top 85%', once: true },
          }),
      });
    });

    inject(DestroyRef).onDestroy(() => split?.revert());
  }
}
