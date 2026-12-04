import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { StartService } from '../../core/services/start.service';
import { TetraController } from '../../three/tetra-controller.service';
import { TetraPoseName } from '../../three/tetra-poses';
import { goToSection, LANDING_SECTIONS, LandingSection } from '../shared/landing-nav';
import { TryButtonComponent } from '../shared/try-button.component';

/** Какая секция сейчас на экране — по позе тетраэдра, которую задают секции. */
const POSE_SECTION: Partial<Record<TetraPoseName, LandingSection>> = {
  about: 'about',
  cycle: 'how',
  how: 'how',
  hidden: 'architecture',
};

const DOCS_URL = '/workspace/knowledge';

@Component({
  selector: 'app-landing-header',
  imports: [RouterLink, TryButtonComponent],
  templateUrl: './landing-header.component.html',
  styleUrl: './landing-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingHeaderComponent {
  protected readonly session = inject(SessionService);
  private readonly start = inject(StartService);
  private readonly router = inject(Router);
  private readonly tetra = inject(TetraController);

  protected readonly menuOpen = signal(false);
  protected readonly sections = LANDING_SECTIONS;
  protected readonly active = computed(() => POSE_SECTION[this.tetra.pose()] ?? null);

  protected go(e: Event, id: LandingSection): void {
    e.preventDefault();
    this.menuOpen.set(false);
    void goToSection(this.router, id);
  }

  /** Документация — внутри рабочего пространства: без имени сначала спрашиваем его. */
  protected docs(e: Event): void {
    e.preventDefault();
    this.menuOpen.set(false);
    if (this.session.hasSession()) void this.router.navigateByUrl(DOCS_URL);
    else this.start.open(DOCS_URL);
  }
}
