import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AGENT_IDS, AgentId } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { TetraController } from '../../three/tetra-controller.service';
import { CtaSectionComponent } from '../shared/cta-section.component';
import { TetraSectionDirective } from '../shared/tetra-section.directive';

/** «О TRINITY»: тетраэдр чуть приближается, краткое описание агентов. */
@Component({
  selector: 'app-about-page',
  imports: [RouterLink, CtaSectionComponent, TetraSectionDirective],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutPage {
  private readonly tetra = inject(TetraController);
  protected readonly orchestrator = AGENT_PROFILES.orchestrator;
  protected readonly agents = AGENT_IDS.filter((id) => id !== 'orchestrator').map((id) => AGENT_PROFILES[id]);

  /** Наведение на описание агента подсвечивает его вершину. */
  protected focus(id: AgentId | null): void {
    this.tetra.highlight.set(id);
  }
}
