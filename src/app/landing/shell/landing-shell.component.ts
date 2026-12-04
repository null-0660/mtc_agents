import { ViewportScroller } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, startWith } from 'rxjs';
import { TetraCanvasComponent } from '../../three/tetra-canvas.component';
import { TetraController } from '../../three/tetra-controller.service';
import { TetraPoseName } from '../../three/tetra-poses';
import { LandingHeaderComponent } from './landing-header.component';
import { LandingFooterComponent } from './landing-footer.component';

/**
 * Общая оболочка лендинга: один canvas с тетраэдром на все публичные страницы,
 * поэтому при переходах он не пересоздаётся, а плавно меняет позу.
 */
@Component({
  selector: 'app-landing-shell',
  imports: [RouterOutlet, TetraCanvasComponent, LandingHeaderComponent, LandingFooterComponent],
  providers: [TetraController],
  host: { '[class.is-inside]': 'tetra.inside()' },
  template: `
    <div class="stage"><app-tetra-canvas /></div>
    <app-landing-header />
    <main class="content"><router-outlet /></main>
    <app-landing-footer />
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
    }
    .stage {
      position: fixed;
      inset: 0;
      z-index: var(--z-canvas);
    }
    .content {
      position: relative;
      z-index: var(--z-content);
      flex: 1;
    }
    .content,
    app-landing-header,
    app-landing-footer {
      transition: opacity var(--dur-slow) var(--ease-out);
    }
    /* Камера внутри тетраэдра: сцена поверх всего, контент прячется. */
    :host(.is-inside) {
      .stage {
        z-index: var(--z-modal);
      }
      .content,
      app-landing-header,
      app-landing-footer {
        opacity: 0;
        pointer-events: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingShellComponent {
  protected readonly tetra = inject(TetraController);

  constructor() {
    const router = inject(Router);
    const tetra = this.tetra;

    // Переход по #секции не прячет заголовок под липкой шапкой.
    inject(ViewportScroller).setOffset(() => [
      0,
      document.querySelector('app-landing-header .header')?.getBoundingClientRect().height ?? 0,
    ]);

    let lastPath: string | null = null;
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // Переход к секции той же страницы (#about) — сцену не сбрасываем.
        const path = router.url.split(/[?#]/)[0];
        if (path === lastPath) return;
        lastPath = path;
        let r = router.routerState.snapshot.root;
        while (r.firstChild) r = r.firstChild;
        tetra.reset();
        tetra.pose.set((r.data['pose'] as TetraPoseName) ?? 'hero');
      });
  }
}
