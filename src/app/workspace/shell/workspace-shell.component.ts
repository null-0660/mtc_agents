import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ToastsComponent } from '../../shared/toasts.component';
import { SettingsModalComponent } from './settings-modal.component';
import { SidebarComponent } from './sidebar.component';
import { TopbarComponent } from './topbar.component';

@Component({
  selector: 'app-workspace-shell',
  imports: [RouterOutlet, SidebarComponent, TopbarComponent, ToastsComponent, SettingsModalComponent],
  template: `
    <app-sidebar [class.is-open]="menuOpen()" (openSettings)="settingsOpen.set(true)" />
    @if (menuOpen()) {
      <div class="scrim" (click)="menuOpen.set(false)"></div>
    }
    <div class="main">
      <app-topbar (toggleMenu)="menuOpen.set(!menuOpen())" />
      <main class="content"><router-outlet /></main>
    </div>
    <app-settings-modal [open]="settingsOpen()" (closed)="settingsOpen.set(false)" />
    <app-toasts />
  `,
  styleUrl: './workspace-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceShellComponent {
  protected readonly menuOpen = signal(false);
  protected readonly settingsOpen = signal(false);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));
  }
}
