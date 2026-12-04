import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AboutPage } from '../about/about.page';
import { LandingArchitecturePage } from '../architecture/landing-architecture.page';
import { HowItWorksPage } from '../how-it-works/how-it-works.page';
import { CtaSectionComponent } from '../shared/cta-section.component';
import { goToSection, LandingSection } from '../shared/landing-nav';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { TetraSectionDirective } from '../shared/tetra-section.directive';
import { TryButtonComponent } from '../shared/try-button.component';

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
    RevealDirective,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly router = inject(Router);

  protected go(e: Event, id: LandingSection): void {
    e.preventDefault();
    void goToSection(this.router, id);
  }
}
