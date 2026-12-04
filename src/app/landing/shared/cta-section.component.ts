import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { ScrubTextDirective } from '../../shared/motion/scrub-text.directive';
import { SplitDirective } from '../../shared/motion/split.directive';
import { TetraSectionDirective } from './tetra-section.directive';
import { TryButtonComponent } from './try-button.component';

/** Финальный блок: тетраэдр возвращается в центр, «Готовы поработать с TRINITY?». */
@Component({
  selector: 'app-cta-section',
  imports: [TryButtonComponent, TetraSectionDirective, RevealDirective, SplitDirective, ScrubTextDirective, MagneticDirective],
  template: `
    <div class="box no-tetra" appTetraSection="cta" appReveal=":scope > :not(.title, .text)" revealFx="zoom">
      <p class="eyebrow">Одна задача. Три эксперта. Один результат.</p>
      <h2 class="title" appSplit="chars">Готовы поработать с TRINITY?</h2>
      <p class="text" appScrubText>
        Поставьте задачу — Orchestrator отдаст её нужному агенту, а вы проверите результат и нажмёте «Принять».
      </p>
      <app-try-button size="lg" label="Попробовать" appMagnetic />
    </div>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      min-height: calc(100dvh - var(--landing-header-h));
      padding: var(--sp-16) var(--landing-gutter);
    }
    .box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--sp-3);
      max-width: 760px;
      padding: var(--sp-12) var(--sp-16);
      /* Мягкий ореол вместо коробки: тетраэдр виден вокруг текста, без жёстких краёв. */
      background: radial-gradient(closest-side, var(--color-bg-glass) 55%, transparent);
      text-align: center;
    }
    .title {
      font-size: var(--fs-3xl);
    }
    .text {
      margin-bottom: var(--sp-4);
      font-size: var(--fs-base);
      line-height: var(--lh-relaxed);
    }
    @media (max-width: 768px) {
      :host {
        align-items: end;
        padding-bottom: var(--sp-10);
      }
      .box {
        padding: var(--sp-6) var(--sp-4);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CtaSectionComponent {}
