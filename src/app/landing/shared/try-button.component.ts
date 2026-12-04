import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { StartService } from '../../core/services/start.service';

/** «Попробовать»: есть сессия — сразу в workspace, нет — модалка «Как вас зовут?». */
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

  private readonly session = inject(SessionService);
  private readonly start = inject(StartService);
  private readonly router = inject(Router);

  protected go(): void {
    if (this.session.hasSession()) this.router.navigateByUrl('/workspace/chat');
    else this.start.open();
  }
}
