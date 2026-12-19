import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ViewModeService } from '../../core/services/view-mode.service';
import { RouterOutlet } from '@angular/router';
import { TetraCanvasComponent } from '../../three/tetra-canvas.component';
import { TetraController } from '../../three/tetra-controller.service';

/**
 * Чат с командой: слева — разговор (пустой или по задаче), справа — тетраэдр,
 * подсвечивающий агента, который сейчас работает. Canvas живёт, пока открыт чат.
 */
@Component({
  selector: 'app-chat-page',
  imports: [RouterOutlet, TetraCanvasComponent],
  providers: [TetraController],
  template: `
    <section class="conversation"><router-outlet /></section>
    @if (view.mode() === 'visual') {
      <aside class="tetra" aria-label="Команда агентов">
        <app-tetra-canvas labelStyle="box" />
      </aside>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 0.8fr);
      height: calc(100dvh - var(--topbar-h));
    }
    :host-context([data-view='simple']) {
      grid-template-columns: minmax(0, 860px);
      justify-content: center;
    }
    .conversation {
      min-width: 0;
      min-height: 0;
    }
    .tetra {
      position: relative;
      min-height: 0;
    }
    @media (max-width: 1200px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
      .tetra {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPage {
  protected readonly view = inject(ViewModeService);
  constructor() {
    // Поза для панели задаётся сразу, без лендинговых поз.
    inject(TetraController).pose.set('panel');
  }
}
