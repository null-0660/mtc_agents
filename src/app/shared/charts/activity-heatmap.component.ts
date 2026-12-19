import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import {
  dayLabel,
  doneTasksText,
  HEAT_LEVELS,
  HEAT_PERIODS,
  HeatCell,
  HeatPeriod,
  periodCells,
  WEEKDAYS_SHORT,
  weekGrid,
} from './activity-heatmap';

interface Tip {
  text: string;
  x: number;
  y: number;
  /** Куда выравнивать плашку относительно клетки: у краёв карточки — к краю, иначе по центру. */
  align: 'start' | 'center' | 'end';
}

/**
 * «Динамика задач» в виде квадратиков, как активность на GitHub.
 * Период выбирается кликом по подписи («7 дней» → месяц, 3 месяца, год). Месяц — календарь по неделям,
 * 3 месяца и год — столбцы-недели (дни сверху вниз). Справа — пояснение и легенда.
 * Наведение на день — тёмная плашка «N выполненных задач на 12 декабря».
 */
@Component({
  selector: 'app-activity-heatmap',
  template: `
    <div class="layout">
    <div class="main">
    <div class="head">
      <div class="picker">
        <button type="button" class="picker__btn" [attr.aria-expanded]="menu()" aria-haspopup="listbox" (click)="menu.set(!menu())">
          {{ periodLabel() }} <span aria-hidden="true">▾</span>
        </button>
        @if (menu()) {
          <ul class="picker__menu" role="listbox" aria-label="Период">
            @for (p of periods; track p.id) {
              <li role="option" [attr.aria-selected]="p.id === period()">
                <button type="button" [class.is-active]="p.id === period()" (click)="choose(p.id)">{{ p.label }}</button>
              </li>
            }
          </ul>
        }
      </div>
      <span class="total">{{ totalText() }}</span>
    </div>

    <div class="board" (pointerleave)="tip.set(null)">
      @if (period() === 'week') {
        <div class="week">
          @for (c of cells(); track c.key) {
            <div class="week__day">
              <span class="cell" [class]="cellClass(c)" tabindex="0" [attr.aria-label]="tipText(c)"
                    (pointerenter)="show($event, c)" (focus)="show($event, c)" (blur)="tip.set(null)"></span>
              <span class="week__label">{{ weekday(c) }}</span>
            </div>
          }
        </div>
      } @else if (period() === 'month') {
        <div class="cal">
          @for (d of weekdays; track d) {
            <span class="cal__wd" aria-hidden="true">{{ d }}</span>
          }
          @for (w of grid().weeks; track $index) {
            @for (c of w; track $index) {
              @if (c) {
                <span class="cell cal__cell" [class]="cellClass(c) + ' cal__cell'" tabindex="0" [attr.aria-label]="tipText(c)"
                      (pointerenter)="show($event, c)" (focus)="show($event, c)" (blur)="tip.set(null)">
                  <i class="cal__num" aria-hidden="true">{{ c.date.getDate() }}</i>
                </span>
              } @else {
                <span class="cell cell--empty cal__cell"></span>
              }
            }
          }
        </div>
      } @else {
        <div class="grid" [class]="'grid grid--' + period()">
          <div class="days" aria-hidden="true">
            @for (d of weekdays; track d; let i = $index) {
              <span>{{ i % 2 === 0 ? d : '' }}</span>
            }
          </div>
          <div class="weeks">
            <div class="months" aria-hidden="true" [style.grid-template-columns]="columns()">
              @for (m of grid().months; track m.col) {
                <span [style.grid-column]="m.col + 1">{{ m.label }}</span>
              }
            </div>
            <div class="cols" [style.grid-template-columns]="columns()">
              @for (w of grid().weeks; track $index) {
                <div class="col">
                  @for (c of w; track $index) {
                    @if (c) {
                      <span class="cell" [class]="cellClass(c)" tabindex="0" [attr.aria-label]="tipText(c)"
                            (pointerenter)="show($event, c)" (focus)="show($event, c)" (blur)="tip.set(null)"></span>
                    } @else {
                      <span class="cell cell--empty"></span>
                    }
                  }
                </div>
              }
            </div>
          </div>
        </div>
      }
      @if (tip(); as t) {
        <span class="tip" role="tooltip" [class]="'tip tip--' + t.align" [style.left.px]="t.x" [style.top.px]="t.y">{{ t.text }}</span>
      }
    </div>

    </div>

    <aside class="side">
      <div class="info">
        <b class="info__title">Как мы отслеживаем активность?</b>
        <p>
          Каждое действие команды записывается в историю TRINITY: создание и завершение задач, смена статусов,
          шаги агентов, отчёты и решения человека. Здесь — сколько задач принято в каждый день.
        </p>
      </div>
      <div class="legend" aria-hidden="true">
        <div class="legend__cells">
          @for (l of levels; track l) {
            <span class="cell cell--legend" [class]="'cell cell--legend heat-' + l"></span>
          }
        </div>
        <div class="legend__labels"><span>Мало задач</span><span>Много задач</span></div>
      </div>
    </aside>
    </div>
  `,
  styles: `
    :host {
      --cell: 14px;
      display: block;
      container-type: inline-size;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(200px, 240px);
      gap: var(--sp-5);
    }
    .main {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      min-width: 0;
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .info {
      padding: var(--sp-3);
      border: 1px solid var(--color-border);
      border-radius: var(--r-sm);
      background: var(--color-surface-soft);
      color: var(--color-text-muted);
      font-size: var(--fs-xs);
      line-height: var(--lh-normal);
      &__title {
        display: block;
        margin-bottom: var(--sp-1);
        color: var(--color-text-strong);
        font-size: var(--fs-sm);
      }
    }
    @container (max-width: 600px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .picker {
      position: relative;
      &__btn {
        padding: var(--sp-1) var(--sp-2);
        border: 0;
        border-radius: var(--r-xs);
        background: var(--color-surface-accent);
        color: var(--color-text-strong);
        font-size: var(--fs-sm);
        cursor: pointer;
      }
      &__menu {
        position: absolute;
        top: calc(100% + var(--sp-1));
        left: 0;
        z-index: var(--z-dropdown);
        min-width: 140px;
        padding: var(--sp-1);
        border: 1px solid var(--color-border);
        border-radius: var(--r-sm);
        background: var(--color-surface);
        box-shadow: var(--shadow-lg);
        list-style: none;
        button {
          width: 100%;
          padding: var(--sp-2);
          border: 0;
          border-radius: var(--r-xs);
          background: none;
          color: var(--color-text);
          text-align: left;
          cursor: pointer;
          &:hover,
          &.is-active {
            background: var(--color-surface-soft);
            color: var(--color-text-strong);
          }
        }
      }
    }
    .total {
      color: var(--color-text-muted);
      font-size: var(--fs-sm);
    }
    .board {
      position: relative;
      padding-top: var(--sp-1);
    }
    .cell {
      display: block;
      width: var(--cell);
      height: var(--cell);
      border-radius: 3px;
      background: var(--heat-0);
      outline: none;
      &:focus-visible {
        box-shadow: 0 0 0 2px var(--color-text-strong);
      }
      &--empty {
        background: transparent;
      }
      &--before {
        background: transparent;
        box-shadow: inset 0 0 0 1px var(--color-border);
      }
    }
    .heat-1 { background: var(--heat-1); }
    .heat-2 { background: var(--heat-2); }
    .heat-3 { background: var(--heat-3); }
    .heat-4 { background: var(--heat-4); }
    .heat-5 { background: var(--heat-5); }
    .week {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: var(--sp-2);
      &__day {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        text-align: center;
        gap: var(--sp-1);
      }
      .cell {
        width: 100%;
        height: auto;
        aspect-ratio: 1.8;
        border-radius: var(--r-xs);
      }
      &__label {
        color: var(--color-text-muted);
        font-size: var(--fs-2xs);
      }
    }
    .cal {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: var(--sp-2);
      &__wd {
        color: var(--color-text-muted);
        font-size: var(--fs-2xs);
        text-align: center;
      }
      &__cell {
        position: relative;
        width: 100%;
        height: auto;
        aspect-ratio: 2.4;
        border-radius: var(--r-xs);
      }
      &__num {
        position: absolute;
        top: 4px;
        left: 6px;
        color: var(--color-text-muted);
        font-size: var(--fs-2xs);
        font-style: normal;
        opacity: 0.7;
      }
    }
    .grid {
      display: flex;
      gap: var(--sp-2);
      width: max-content;
      &--quarter {
        width: 100%;
        .weeks { flex: 1; min-width: 0; }
        .days { grid-template-rows: repeat(7, 1fr); line-height: 1; align-items: center; gap: 6px; }
        .col { grid-template-rows: repeat(7, auto); gap: 6px; }
        .cols, .months { column-gap: 6px; }
        .cell { width: 100%; height: auto; aspect-ratio: 1.8; border-radius: var(--r-xs); }
      }
      &--year {
        width: 100%;
        .weeks { flex: 1; min-width: 0; }
        .days { grid-template-rows: repeat(7, 1fr); line-height: 1; align-items: center; }
        .col { grid-template-rows: repeat(7, auto); gap: 2px; }
        .cols, .months { column-gap: 2px; }
        .cell { width: 100%; height: auto; aspect-ratio: 1; border-radius: 2px; }
      }
    }
    .days {
      display: grid;
      grid-template-rows: repeat(7, var(--cell));
      gap: 3px;
      margin-top: calc(var(--fs-2xs) + var(--sp-1));
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
      line-height: var(--cell);
    }
    .months {
      display: grid;
      column-gap: 3px;
      height: calc(var(--fs-2xs) + var(--sp-1));
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
      white-space: nowrap;
    }
    .cols {
      display: grid;
      gap: 3px;
    }
    .col {
      display: grid;
      grid-template-rows: repeat(7, var(--cell));
      gap: 3px;
    }
    .tip {
      position: absolute;
      z-index: var(--z-dropdown);
      padding: var(--sp-1) var(--sp-2);
      border-radius: var(--r-xs);
      background: var(--heat-tooltip-bg);
      color: var(--heat-tooltip-text);
      font-size: var(--fs-xs);
      white-space: nowrap;
      pointer-events: none;
      transform: translate(-50%, calc(-100% - 6px));
      &--start { transform: translate(-12px, calc(-100% - 6px)); }
      &--end { transform: translate(calc(-100% + 12px), calc(-100% - 6px)); }
    }
    .legend {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--color-border);
      border-radius: var(--r-sm);
      color: var(--color-text-muted);
      font-size: var(--fs-2xs);
      &__cells {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 4px;
        .cell { width: 100%; height: auto; aspect-ratio: 1; border-radius: var(--r-xs); }
      }
      &__labels {
        display: flex;
        justify-content: space-between;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityHeatmapComponent {
  /** Выполненные задачи по дням: ключ YYYY-MM-DD → число. */
  readonly counts = input.required<Map<string, number>>();
  /** Начало работы с TRINITY: более ранние дни не закрашиваются. */
  readonly start = input<Date | null>(null);
  /** Сегодня (для тестов можно подменить). */
  readonly today = input<Date>(new Date());

  protected readonly periods = HEAT_PERIODS;
  protected readonly weekdays = WEEKDAYS_SHORT;
  protected readonly levels = Array.from({ length: HEAT_LEVELS }, (_, i) => i);
  protected readonly period = signal<HeatPeriod>('week');
  protected readonly menu = signal(false);
  protected readonly tip = signal<Tip | null>(null);

  protected readonly periodLabel = computed(() => HEAT_PERIODS.find((p) => p.id === this.period())!.label);
  protected readonly cells = computed(() => {
    const days = HEAT_PERIODS.find((p) => p.id === this.period())!.days;
    return periodCells(this.counts(), days, this.today(), this.start());
  });
  protected readonly grid = computed(() => weekGrid(this.cells()));
  /** 3 месяца и год растягиваются на ширину карточки. */
  protected readonly columns = computed(() => {
    const n = this.grid().weeks.length;
    return this.period() === 'week' ? `repeat(${n}, var(--cell))` : `repeat(${n}, minmax(0, 1fr))`;
  });
  protected readonly totalText = computed(() => {
    const n = this.cells().reduce((s, c) => s + c.count, 0);
    return `${doneTasksText(n)} за период`;
  });

  protected choose(p: HeatPeriod): void {
    this.period.set(p);
    this.menu.set(false);
    this.tip.set(null);
  }

  protected cellClass(c: HeatCell): string {
    return c.before ? 'cell cell--before' : `cell heat-${c.level}`;
  }

  protected weekday(c: HeatCell): string {
    return WEEKDAYS_SHORT[(c.date.getDay() + 6) % 7];
  }

  protected tipText(c: HeatCell): string {
    return c.before ? `${dayLabel(c.date)} — до начала работы с TRINITY` : `${doneTasksText(c.count)} на ${dayLabel(c.date)}`;
  }

  protected show(e: Event, c: HeatCell): void {
    const cell = e.target as HTMLElement;
    const board = cell.closest('.board') as HTMLElement;
    const a = cell.getBoundingClientRect();
    const b = board.getBoundingClientRect();
    const x = a.left - b.left + a.width / 2;
    const align = x < 110 ? 'start' : x > b.width - 110 ? 'end' : 'center';
    this.tip.set({ text: this.tipText(c), x, y: a.top - b.top, align });
  }
}
