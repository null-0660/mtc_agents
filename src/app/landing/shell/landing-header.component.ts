import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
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
  protected readonly auth = inject(AuthService);
  private readonly start = inject(StartService);
  private readonly router = inject(Router);
  private readonly tetra = inject(TetraController);

  protected readonly menuOpen = signal(false);
  protected readonly sections = LANDING_SECTIONS;
  protected readonly active = computed(() => POSE_SECTION[this.tetra.pose()] ?? null);

  constructor() {
    // http: узнаём, вошёл ли пользователь, чтобы показать «Продолжить как …».
    if (this.auth.isHttp) this.auth.ensure().subscribe();
  }

  protected signIn(): void {
    this.menuOpen.set(false);
    this.start.open('/workspace/chat', 'login');
  }

  protected go(e: Event, id: LandingSection): void {
    e.preventDefault();
    this.menuOpen.set(false);
    void goToSection(this.router, id);
  }

  /** Документация — внутри рабочего пространства: без имени сначала спрашиваем его. */
  protected docs(e: Event): void {
    e.preventDefault();
    this.menuOpen.set(false);
    if (this.auth.signedIn()) void this.router.navigateByUrl(DOCS_URL);
    else this.start.open(DOCS_URL);
  }
}
