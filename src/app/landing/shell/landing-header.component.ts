import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { TryButtonComponent } from '../shared/try-button.component';

@Component({
  selector: 'app-landing-header',
  imports: [RouterLink, RouterLinkActive, TryButtonComponent],
  templateUrl: './landing-header.component.html',
  styleUrl: './landing-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingHeaderComponent {
  protected readonly session = inject(SessionService);
  protected readonly menuOpen = signal(false);

  protected readonly links = [
    { path: '/about', label: 'О TRINITY' },
    { path: '/how-it-works', label: 'Как это работает' },
    { path: '/architecture', label: 'Архитектура' },
    { path: '/workspace/knowledge', label: 'Документация' },
  ];
}
