import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Квадратик с инициалами. */
@Component({
  selector: 'app-avatar',
  template: `{{ initials() }}`,
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: var(--size, 32px);
      height: var(--size, 32px);
      border-radius: var(--r-sm);
      background: var(--c-rose);
      color: var(--c-ink-900);
      font-size: var(--fs-xs);
      font-weight: var(--fw-semibold);
    }
  `,
  host: { '[attr.aria-label]': 'name()', role: 'img', '[style.--size]': 'size() + "px"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarComponent {
  readonly initials = input.required<string>();
  readonly name = input('');
  readonly size = input(32);
}
