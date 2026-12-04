import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing-footer',
  imports: [RouterLink],
  template: `
    <footer class="footer">
      <span>TRINITY — три специализации, единый интеллект.</span>
      <nav class="links" aria-label="Нижнее меню">
        <a routerLink="/architecture">Архитектура</a>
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
export class LandingFooterComponent {}
