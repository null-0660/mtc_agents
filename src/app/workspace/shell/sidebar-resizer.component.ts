import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SIDEBAR_MAX, SIDEBAR_MIN, SidebarLayoutService } from '../../core/services/sidebar-layout.service';

const KEY_STEP = 16;

/**
 * Край сайдбара: тянуть мышью — менять ширину (влево до упора — свернуть до иконок),
 * двойной клик — свернуть/развернуть, стрелки ←/→ с клавиатуры — шаг 16px.
 */
@Component({
  selector: 'app-sidebar-resizer',
  template: '',
  host: {
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'Ширина бокового меню',
    '[attr.aria-valuemin]': 'min',
    '[attr.aria-valuemax]': 'max',
    '[attr.aria-valuenow]': 'layout.collapsed() ? 0 : layout.width()',
    title: 'Потяните, чтобы изменить ширину. Двойной клик — свернуть',
    tabindex: '0',
    '[class.is-active]': 'layout.resizing()',
    '(pointerdown)': 'start($event)',
    '(dblclick)': 'layout.toggle()',
    '(keydown)': 'key($event)',
  },
  styles: `
    :host {
      position: absolute;
      top: 0;
      right: calc(var(--sp-2) * -1);
      bottom: 0;
      z-index: 2;
      width: var(--sp-4);
      cursor: col-resize;
      touch-action: none;
    }

    :host::after {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 2px;
      transform: translateX(-50%);
      background: transparent;
      transition: background var(--dur-fast) ease;
    }

    :host(:hover)::after,
    :host(.is-active)::after,
    :host(:focus-visible)::after {
      background: var(--color-sidebar-active);
    }

    :host(:focus-visible) {
      outline: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarResizerComponent {
  protected readonly layout = inject(SidebarLayoutService);
  protected readonly min = SIDEBAR_MIN;
  protected readonly max = SIDEBAR_MAX;

  protected start(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    // Левый край сайдбара — левый край окна, поэтому ширина равна координате указателя
    const left = (handle.parentElement?.getBoundingClientRect().left ?? 0) + window.scrollX;
    handle.setPointerCapture(e.pointerId);
    this.layout.resizing.set(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const move = (ev: PointerEvent) => this.layout.resizeTo(ev.clientX - left);
    const stop = () => {
      this.layout.resizing.set(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }

  protected key(e: KeyboardEvent): void {
    if (e.key === 'ArrowLeft') this.layout.nudge(-KEY_STEP);
    else if (e.key === 'ArrowRight') this.layout.nudge(KEY_STEP);
    else if (e.key === 'Enter' || e.key === ' ') this.layout.toggle();
    else return;
    e.preventDefault();
  }
}
