import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HowPreviewComponent } from './how-preview.component';
import { CtaSectionComponent } from '../shared/cta-section.component';
import { TetraSectionDirective } from '../shared/tetra-section.directive';
import { TryButtonComponent } from '../shared/try-button.component';

/** Главная: hero → «Как это работает» → финальный блок. Тетраэдр следует за секциями. */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, TryButtonComponent, HowPreviewComponent, CtaSectionComponent, TetraSectionDirective],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  protected scrollTo(e: Event, id: string): void {
    e.preventDefault();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
}
