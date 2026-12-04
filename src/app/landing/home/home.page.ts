import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject } from '@angular/core';
import { CLEAR, gsap, reducedMotion } from '../../shared/motion/motion';
import { Router } from '@angular/router';
import { AboutPage } from '../about/about.page';
import { LandingArchitecturePage } from '../architecture/landing-architecture.page';
import { HowItWorksPage } from '../how-it-works/how-it-works.page';
import { CtaSectionComponent } from '../shared/cta-section.component';
import { goToSection, LandingSection } from '../shared/landing-nav';
import { TetraSectionDirective } from '../shared/tetra-section.directive';
import { TryButtonComponent } from '../shared/try-button.component';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { CycleSectionComponent } from '../cycle/cycle-section.component';
import { MarqueeComponent } from '../marquee/marquee.component';

/**
 * Длинная главная: hero → О TRINITY → Как это работает → Архитектура → финальный блок.
 * Тетраэдр следует за секциями (appTetraSection), шапка прокручивает к нужной.
 */
@Component({
  selector: 'app-home-page',
  imports: [
    TryButtonComponent,
    AboutPage,
    HowItWorksPage,
    LandingArchitecturePage,
    CtaSectionComponent,
    TetraSectionDirective,
    MagneticDirective,
    MarqueeComponent,
    CycleSectionComponent,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly router = inject(Router);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ctx: gsap.Context | undefined;
    afterNextRender(() => {
      if (reducedMotion()) return;
      ctx = gsap.context(() => this.animateHero(), host);
    });
    inject(DestroyRef).onDestroy(() => ctx?.revert());
  }

  /** Вступление первого экрана и «уход» текста вверх при прокрутке. */
  private animateHero(): void {
    gsap
      .timeline({ defaults: { ease: 'expo.out', duration: 1.2, clearProps: CLEAR }, delay: 0.2 })
      .from('.hero__eyebrow', { y: 24, autoAlpha: 0, letterSpacing: '0.4em' })
      .from('.hero__title img', { scale: 0.7, y: 40, autoAlpha: 0, filter: 'blur(20px)', duration: 1.6 }, '-=0.9')
      .from('.hero__slogan', { y: 30, autoAlpha: 0, filter: 'blur(8px)' }, '-=1.1')
      .from('.hero__lead', { y: 30, autoAlpha: 0 }, '-=1')
      .from('.hero__actions > *', { y: 30, scale: 0.9, autoAlpha: 0, stagger: 0.12, ease: 'back.out(1.6)' }, '-=0.9')
      .from('.hero__scroll', { autoAlpha: 0, y: -20, duration: 0.8 }, '-=0.4');

    gsap.to('.hero__text', {
      y: -160,
      scale: 0.92,
      autoAlpha: 0,
      ease: 'none',
      scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 15%', scrub: 0.6 },
    });

    // Полоса прогресса прокрутки всей страницы.
    gsap.to('.scroll-progress', {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
    });
  }

  protected go(e: Event, id: LandingSection): void {
    e.preventDefault();
    void goToSection(this.router, id);
  }
}
