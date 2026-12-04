import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CtaSectionComponent } from '../shared/cta-section.component';
import { TetraSectionDirective } from '../shared/tetra-section.directive';
import { TryButtonComponent } from '../shared/try-button.component';

/** Главная + финальный блок (p8). Тетраэдр — справа, при скролле уезжает в центр. */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, TryButtonComponent, CtaSectionComponent, TetraSectionDirective],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {}
