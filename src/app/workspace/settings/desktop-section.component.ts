import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

/** Установщик TRINITY для Windows (файл раздаётся сайтом из public/download). */
export const DESKTOP_SETUP_URL = 'download/TRINITY-setup.cmd';
const INSTALL_COMMAND =
  'irm https://raw.githubusercontent.com/null-0660/mtc_agents/frontend/public/download/install.ps1 | iex';
const GUIDE_URL = 'https://github.com/null-0660/mtc_agents/blob/frontend/docs/LOCAL_MODEL.md';

/** «Приложение для Windows»: TRINITY на своём компьютере с моделью из LM Studio / Ollama. */
@Component({
  selector: 'app-desktop-section',
  template: `
    <section class="section" aria-labelledby="desktop-title">
      <div class="head">
        <div>
          <h2 id="desktop-title" class="title">Приложение для Windows</h2>
          <p class="desc">
            TRINITY на вашем компьютере: агенты работают на модели из LM Studio или Ollama — без ключей и лимита
            запусков, данные не уходят в интернет.
          </p>
        </div>
        <a class="btn btn--primary" [href]="setupUrl" download>Скачать для Windows</a>
      </div>

      <ol class="steps">
        <li>
          Запустите скачанный <code>TRINITY-setup.cmd</code>. Если Windows предупредит о неизвестном файле —
          «Подробнее» → «Выполнить в любом случае».
        </li>
        <li>Установщик проверит Python, Node.js и Git и предложит поставить недостающие.</li>
        <li>На рабочем столе появится ярлык <b>TRINITY</b> — он открывает TRINITY отдельным окном.</li>
        <li>Скачайте модель с поддержкой инструментов (например, qwen3-8b) в LM Studio или Ollama — TRINITY сам включит сервер и подключит её.</li>
      </ol>

      <div class="cmd">
        <span class="hint">Или одной командой в PowerShell:</span>
        <div class="cmd__row">
          <code class="cmd__text">{{ command }}</code>
          <button type="button" class="btn btn--outline" (click)="copy()">{{ copied() ? 'Скопировано' : 'Копировать' }}</button>
        </div>
      </div>

      <p class="hint">
        Повторный запуск установщика обновляет TRINITY.
        <a [href]="guideUrl" target="_blank" rel="noopener">Подробная инструкция</a>
      </p>
    </section>
  `,
  styleUrl: './settings-section.scss',
  styles: `
    .head .btn {
      flex-shrink: 0;
    }
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      margin: 0;
      padding-left: var(--sp-5);
      font-size: var(--fs-sm);
      color: var(--color-text-muted);
      line-height: var(--lh-normal);
      b {
        color: var(--color-text-strong);
      }
    }
    .cmd {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      &__row {
        display: flex;
        align-items: center;
        gap: var(--sp-2);
      }
      &__text {
        flex: 1;
        min-width: 0;
        overflow-x: auto;
        padding: var(--sp-2) var(--sp-3);
        border: 1px solid var(--color-border);
        border-radius: var(--r-sm);
        background: var(--color-surface-soft);
        font-size: var(--fs-xs);
        white-space: nowrap;
      }
    }
    a:not(.btn) {
      color: var(--color-text-strong);
      text-decoration: underline;
    }
    @media (max-width: 640px) {
      .head {
        flex-direction: column;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopSectionComponent {
  private readonly toast = inject(ToastService);
  protected readonly setupUrl = DESKTOP_SETUP_URL;
  protected readonly command = INSTALL_COMMAND;
  protected readonly guideUrl = GUIDE_URL;
  protected readonly copied = signal(false);

  protected copy(): void {
    navigator.clipboard?.writeText(this.command).then(
      () => {
        this.copied.set(true);
        setTimeout(() => this.copied.set(false), 2000);
      },
      () => this.toast.show('Не удалось скопировать — выделите команду вручную', 'error'),
    );
  }
}
