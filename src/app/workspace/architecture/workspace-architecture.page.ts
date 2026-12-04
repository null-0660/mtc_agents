import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ArchitectureViewComponent } from '../../features/architecture/architecture-view.component';

@Component({
  selector: 'app-workspace-architecture-page',
  imports: [ArchitectureViewComponent],
  template: `<app-architecture-view [compact]="true" />`,
  styles: `
    :host {
      display: block;
      padding: var(--sp-6) var(--sp-8) var(--sp-10);
    }
    @media (max-width: 640px) {
      :host {
        padding: var(--sp-4);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceArchitecturePage {}
