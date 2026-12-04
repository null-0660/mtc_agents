import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { goToSection } from '../shared/landing-nav';

@Component({
  selector: 'app-landing-footer',
  imports: [],
  template: `
    <footer class="footer">
      <span>TRINITY — три специализации, единый интеллект.</span>
      <nav class="links" aria-label="Нижнее меню">
        <a href="#architecture" (click)="toArchitecture($event)">Архитектура</a>
        <span class="muted-inv">AI-агенты ML-команды</span>
      </nav>
    </footer>
  `,
  styles: `
    :host {
      position: relative;
      z-index: var(--z-content);
      display: block;
      background: var(--color-footer);
      color: var(--color-text-inverse);
    }
    .footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      padding: var(--sp-8) var(--landing-gutter);
      font-size: var(--fs-md);
    }
    .links {
      display: flex;
      gap: var(--sp-6);
      font-size: var(--fs-sm);
    }
    .muted-inv {
      color: var(--color-sidebar-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingFooterComponent {
  private readonly router = inject(Router);

  protected toArchitecture(e: Event): void {
    e.preventDefault();
    void goToSection(this.router, 'architecture');
  }
}
