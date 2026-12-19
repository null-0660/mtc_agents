import { HelpModalComponent } from './help-modal.component';
import { HelpService } from '../../core/services/help.service';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SidebarLayoutService } from '../../core/services/sidebar-layout.service';
import { gsap, MOTION, reducedMotion } from '../../shared/motion/motion';
import { ToastsComponent } from '../../shared/toasts.component';
import { SidebarResizerComponent } from './sidebar-resizer.component';
import { SidebarComponent } from './sidebar.component';
import { TopbarComponent } from './topbar.component';

@Component({
  selector: 'app-workspace-shell',
  imports: [RouterOutlet, SidebarComponent, SidebarResizerComponent, TopbarComponent, ToastsComponent, HelpModalComponent],
  template: `
    <div class="side">
      <app-sidebar [class.is-open]="menuOpen()" [collapsed]="layout.collapsed()" />
      <app-sidebar-resizer />
    </div>
    @if (menuOpen()) {
      <div class="scrim" (click)="menuOpen.set(false)"></div>
    }
    <div class="main">
      <app-topbar (toggleMenu)="menuOpen.set(!menuOpen())" />
      <main class="content"><router-outlet /></main>
    </div>
    <app-toasts />
    <app-help-modal [open]="help.open()" (closed)="help.open.set(false)" />
  `,
  host: {
    '[style.--sidebar-current]': 'layout.column()',
    '[class.is-resizing]': 'layout.resizing()',
  },
  styleUrl: './workspace-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceShellComponent {
  protected readonly help = inject(HelpService);
  protected readonly menuOpen = signal(false);
  protected readonly layout = inject(SidebarLayoutService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.menuOpen.set(false);
        this.enter();
      });
  }

  /** Плавный вход нового экрана: страница чуть поднимается и проявляется. */
  private enter(): void {
    if (reducedMotion()) return;
    const page = this.host.querySelector('.content > router-outlet + *');
    if (!page) return;
    gsap.fromTo(
      page,
      { autoAlpha: 0, y: MOTION.shift / 2 },
      { autoAlpha: 1, y: 0, duration: 0.6, ease: MOTION.ease, clearProps: 'transform,opacity,visibility', overwrite: true },
    );
  }
}
