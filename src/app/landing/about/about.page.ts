import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AGENT_IDS, AgentId } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { TetraController } from '../../three/tetra-controller.service';
import { goToSection } from '../shared/landing-nav';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { ScrubTextDirective } from '../../shared/motion/scrub-text.directive';
import { SplitDirective } from '../../shared/motion/split.directive';
import { TiltDirective } from '../../shared/motion/tilt.directive';
import { TetraSectionDirective } from '../shared/tetra-section.directive';

/** Секция «О TRINITY»: тетраэдр чуть приближается, краткое описание агентов. */
@Component({
  selector: 'app-about-page',
  imports: [TetraSectionDirective, RevealDirective, SplitDirective, ScrubTextDirective, TiltDirective],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutPage {
  private readonly tetra = inject(TetraController);
  private readonly router = inject(Router);
  protected readonly orchestrator = AGENT_PROFILES.orchestrator;
  protected readonly agents = AGENT_IDS.filter((id) => id !== 'orchestrator').map((id) => AGENT_PROFILES[id]);

  protected next(e: Event): void {
    e.preventDefault();
    void goToSection(this.router, 'how');
  }

  /** Наведение на описание агента подсвечивает его вершину. */
  protected focus(id: AgentId | null): void {
    this.tetra.highlight.set(id);
  }
}
