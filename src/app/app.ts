import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { StartService } from './core/services/start.service';
import { NameModalComponent } from './shared/name-modal/name-modal.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, NameModalComponent],
  template: '<router-outlet /><app-name-modal />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  constructor() {
    const router = inject(Router);
    const start = inject(StartService);
    // ?start=1&next=/workspace/... — guard прислал без сессии → открываем «Как вас зовут?».
    router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const tree = router.parseUrl(router.url);
        if (tree.queryParams['start']) {
          start.open(tree.queryParams['next'] ?? '/workspace/chat');
          router.navigate([], { queryParams: {}, replaceUrl: true });
        }
      });
  }
}
