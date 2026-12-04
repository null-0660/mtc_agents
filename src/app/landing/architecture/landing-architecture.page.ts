import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ArchitectureViewComponent } from '../../features/architecture/architecture-view.component';
import { TetraSectionDirective } from '../shared/tetra-section.directive';

/** Секция «Архитектура»: схема системы. 3D-тетраэдр здесь скрыт — в схеме он свой. */
@Component({
  selector: 'app-landing-architecture-page',
  imports: [ArchitectureViewComponent, TetraSectionDirective],
  template: `
    <div class="wrap" appTetraSection="hidden"><app-architecture-view /></div>
  `,
  styles: `
    .wrap {
      max-width: 1320px;
      margin: 0 auto;
      padding: var(--sp-10) var(--landing-gutter) var(--sp-8);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingArchitecturePage {}
