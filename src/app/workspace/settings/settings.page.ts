import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { SettingsApi } from '../../core/api';
import { apiErrorMessage } from '../../core/api/http/api-error';
import { Settings } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { AccountSectionComponent } from './account-section.component';
import { GithubSectionComponent } from './github-section.component';
import { LlmSectionComponent } from './llm-section.component';
import { PlanSectionComponent } from './plan-section.component';
import { DesktopSectionComponent } from './desktop-section.component';

/** /workspace/settings — аккаунт, тариф, модель ИИ, GitHub. */
@Component({
  selector: 'app-settings-page',
  imports: [AccountSectionComponent, PlanSectionComponent, LlmSectionComponent, DesktopSectionComponent, GithubSectionComponent],
  template: `
    <div class="page">
      <app-account-section />
      @if (settings(); as s) {
        <app-plan-section [plan]="s.plan" [local]="!isHttp" />
        <app-llm-section [llm]="s.llm" [local]="!isHttp" (changed)="settings.set($event)" />
        @if (!s.llm.localModels) {
          <app-desktop-section />
        }
        <app-github-section [github]="s.github" [available]="api.githubAvailable" (changed)="settings.set($event)" />
      } @else if (error(); as e) {
        <p class="error" role="alert">Не удалось загрузить настройки: {{ e }}</p>
      } @else {
        <p class="muted">Загружаем настройки…</p>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
      max-width: 760px;
      margin: 0 auto;
      padding: var(--sp-8);
    }
    .error {
      color: var(--c-danger);
    }
    @media (max-width: 560px) {
      .page {
        gap: var(--sp-4);
        padding: var(--sp-4);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  protected readonly api = inject(SettingsApi);
  protected readonly isHttp = inject(AuthService).isHttp;
  protected readonly settings = signal<Settings | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.api.get().subscribe({
      next: (s) => this.settings.set(s),
      error: (e: unknown) => this.error.set(apiErrorMessage(e)),
    });
  }
}
