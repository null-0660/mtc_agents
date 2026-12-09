import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { StartService } from '../../core/services/start.service';

/** «Попробовать»: вошли — сразу в workspace, нет — «Как вас зовут?» (local) или регистрация (http). */
@Component({
  selector: 'app-try-button',
  template: `
    <button type="button" class="btn btn--primary" [class.btn--lg]="size() === 'lg'" (click)="go()">
      {{ label() }}
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TryButtonComponent {
  readonly size = input<'md' | 'lg'>('lg');
  readonly label = input('Попробовать →');

  private readonly auth = inject(AuthService);
  private readonly start = inject(StartService);
  private readonly router = inject(Router);

  protected go(): void {
    if (this.auth.signedIn()) this.router.navigateByUrl('/workspace/chat');
    else this.start.open();
  }
}
