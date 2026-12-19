import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalComponent } from '../../shared/modal/modal.component';

/** «Помощь и поддержка»: как пользоваться TRINITY за 5 шагов и что делать, если что-то не работает. */
@Component({
  selector: 'app-help-modal',
  imports: [ModalComponent, RouterLink],
  template: `
    <app-modal [open]="open()" (closed)="closed.emit()" labelledBy="help-title" [width]="620">
      <h2 id="help-title" class="title">Как пользоваться TRINITY</h2>
      <ol class="steps">
        <li><b>Поставьте задачу</b> — в чате («Новый чат») или кнопкой «+ Новая задача» на доске.
          Например: «Проверь качество таблицы кликов».</li>
        <li><b>Агент работает сам</b>: Orchestrator выбирает Analyst, Data Engineer или ML Engineer; тот пишет план,
          код, гоняет тесты и сохраняет код в GitHub.</li>
        <li><b>Проверьте итоги</b> — карточка «Итоги» в чате: вердикт, находки, проверки, файлы.</li>
        <li><b>Решите</b>: «Принять» или «Вернуть на доработку» с причиной — агент перезапустится с вашим комментарием.</li>
        <li><b>Смотрите результат</b> на Dashboard: сколько задач принято и сколько времени сэкономлено.</li>
      </ol>

      <h3 class="sub">Подсказки</h3>
      <ul class="tips">
        <li><b>/вопрос …</b> — спросить Orchestrator, задача не создаётся. <b>/задача …</b> — сразу задача агенту.</li>
        <li>Свой репозиторий и ветка — <a routerLink="/workspace/settings" (click)="closed.emit()">Настройки → GitHub</a>.
          Своя модель ИИ — там же, «Модель ИИ».</li>
        <li>15 контрольных задач команды — кнопка «Контрольные задачи» на доске.</li>
        <li>Скрытые из «Недавних» чаты — в сайдбаре «Скрытые», задачи всегда есть на доске.</li>
      </ul>

      <h3 class="sub">Если что-то не работает</h3>
      <ul class="tips">
        <li><b>«Модель не найдена» / «лимит запусков»</b> — Настройки → Модель ИИ: там написана причина и что сделать.</li>
        <li><b>«Не выполнено — нужна помощь»</b> — откройте итоги: там шаг, на котором агент остановился.
          Уточните задачу и верните на доработку.</li>
        <li><b>Коммит не попал в GitHub</b> — проверьте токен и права на запись в Настройках → GitHub.</li>
      </ul>

      <div class="row">
        <a routerLink="/workspace/knowledge" class="btn btn--outline btn--sm" (click)="closed.emit()">Документация</a>
        <button type="button" class="btn btn--primary btn--sm" (click)="closed.emit()">Понятно</button>
      </div>
    </app-modal>
  `,
  styles: `
    :host { color: var(--color-text); }
    .title { font-size: var(--fs-xl); margin-bottom: var(--sp-3); }
    .sub { margin: var(--sp-4) 0 var(--sp-2); font-size: var(--fs-base); }
    .steps, .tips { display: flex; flex-direction: column; gap: var(--sp-2); margin: 0; padding-left: var(--sp-5);
      font-size: var(--fs-sm); line-height: var(--lh-relaxed); }
    a:not(.btn) { color: var(--color-text-strong); text-decoration: underline; }
    .row { display: flex; justify-content: flex-end; gap: var(--sp-2); margin-top: var(--sp-5); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpModalComponent {
  readonly open = input(false);
  readonly closed = output<void>();
}
