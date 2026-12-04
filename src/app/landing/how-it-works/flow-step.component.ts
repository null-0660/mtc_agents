import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface FlowStep {
  title: string;
  text: string;
  done: string;
}

/** Шаг анимации: номер в круге, заголовок, текст, «✓ …». */
@Component({
  selector: 'app-flow-step',
  template: `
    <span class="num" aria-hidden="true">{{ index() + 1 }}</span>
    <div class="body">
      <p class="title">{{ (index() + 1).toString().padStart(2, '0') }} · {{ step().title }}</p>
      <p class="text">{{ step().text }}</p>
      <p class="done" [class.is-visible]="state() === 'done'">✓ {{ step().done }}</p>
    </div>
  `,
  styleUrl: './flow-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-active]': 'state() === "active"',
    '[class.is-done]': 'state() === "done"',
    '[attr.aria-current]': 'state() === "active" ? "step" : null',
  },
})
export class FlowStepComponent {
  readonly step = input.required<FlowStep>();
  readonly index = input.required<number>();
  readonly state = input<'idle' | 'active' | 'done'>('idle');
}
