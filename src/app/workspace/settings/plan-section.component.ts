import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PLAN_LABEL, PlanInfo } from '../../core/models';

/** «Тариф»: сколько запусков на ключе TRINITY осталось сегодня. */
@Component({
  selector: 'app-plan-section',
  template: `
    <section class="section" aria-labelledby="plan-title">
      <div class="head">
        <div>
          <h2 id="plan-title" class="title">Тариф</h2>
          <p class="desc">{{ label() }}</p>
        </div>
        <span class="chip">{{ plan().name === 'own_key' ? 'без лимита' : 'free' }}</span>
      </div>

      @if (local()) {
        <p class="note">Локальный режим: агенты работают в браузере по сценариям, лимита запусков нет.</p>
      } @else if (plan().runsLimit; as limit) {
        <div>
          <div class="row usage">
            <span>Запусков сегодня</span>
            <b>{{ plan().runsUsedToday }} / {{ limit }}</b>
          </div>
          <div class="progress" role="progressbar" [attr.aria-valuenow]="plan().runsUsedToday" aria-valuemin="0"
               [attr.aria-valuemax]="limit">
            <div class="progress__bar" [style.width.%]="percent()"></div>
          </div>
          <p class="hint">Запуски идут на ключе TRINITY. Подключите свой ключ ниже — лимит снимется.</p>
        </div>
      } @else {
        <p class="desc">Запусков сегодня: {{ plan().runsUsedToday }}. Агенты работают на вашем ключе, лимита нет.</p>
      }
    </section>
  `,
  styleUrl: './settings-section.scss',
  styles: `
    .usage {
      justify-content: space-between;
      margin-bottom: var(--sp-2);
      font-size: var(--fs-md);
    }
    .hint {
      display: block;
      margin-top: var(--sp-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanSectionComponent {
  readonly plan = input.required<PlanInfo>();
  readonly local = input(false);

  protected readonly label = computed(() => PLAN_LABEL[this.plan().name]);
  protected readonly percent = computed(() => {
    const { runsUsedToday, runsLimit } = this.plan();
    return runsLimit ? Math.min(100, (runsUsedToday / runsLimit) * 100) : 0;
  });
}
