import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TetraSectionDirective } from '../shared/tetra-section.directive';

interface Step {
  title: string;
  text: string;
}

const STEPS: Step[] = [
  { title: 'Вы ставите задачу', text: '«Проверь качество таблицы кликов» — обычным текстом в чате.' },
  { title: 'Orchestrator выбирает агента', text: 'Analyst, Data Engineer или ML Engineer — по смыслу задачи.' },
  { title: 'Агент делает работу', text: 'База знаний → план → код → тесты → коммит в GitHub.' },
  { title: 'Вы проверяете результат', text: 'Отчёт, тесты и коммит. «Принять» или «Вернуть на доработку».' },
];

/** Короткий блок «Как это работает» на главной; полная анимация — на /how-it-works. */
@Component({
  selector: 'app-how-preview',
  imports: [RouterLink, TetraSectionDirective],
  template: `
    <div class="panel no-tetra" appTetraSection="how">
      <p class="eyebrow">Как это работает</p>
      <h2 class="title">От задачи до результата — без ручной рутины</h2>
      <ol class="steps">
        @for (s of steps; track s.title; let i = $index) {
          <li class="step">
            <span class="step__num">{{ i + 1 }}</span>
            <div>
              <p class="step__title">{{ s.title }}</p>
              <p class="step__text">{{ s.text }}</p>
            </div>
          </li>
        }
      </ol>
      <a routerLink="/how-it-works" class="btn btn--secondary btn--lg">▶&nbsp; Смотреть анимацию</a>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      min-height: calc(100dvh - var(--landing-header-h));
      padding: var(--sp-12) var(--landing-gutter);
      scroll-margin-top: var(--landing-header-h);
    }
    .panel {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-4);
      width: 100%;
      max-width: 460px;
      margin-right: var(--sp-16);
    }
    .title {
      font-size: var(--fs-2xl);
    }
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      width: 100%;
      margin: var(--sp-2) 0 var(--sp-2);
      padding: 0;
      list-style: none;
    }
    .step {
      display: grid;
      grid-template-columns: 32px 1fr;
      gap: var(--sp-3);
      padding: var(--sp-4);
      border: 1px solid var(--color-border);
      border-radius: var(--r-lg);
      background: var(--color-bg-glass);
      backdrop-filter: blur(8px);
    }
    .step__num {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--r-pill);
      background: var(--color-surface-accent);
      color: var(--color-text-strong);
      font-weight: var(--fw-semibold);
    }
    .step__title {
      color: var(--color-text-strong);
      font-weight: var(--fw-medium);
    }
    .step__text {
      margin-top: 2px;
      font-size: var(--fs-sm);
    }
    @media (max-width: 1180px) {
      .panel {
        margin-right: 0;
      }
    }
    @media (max-width: 768px) {
      :host {
        justify-content: center;
        padding-top: 50vh;
      }
      .panel .btn {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HowPreviewComponent {
  protected readonly steps = STEPS;
}
