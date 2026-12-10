import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { SettingsApi } from '../../core/api';
import { apiErrorMessage } from '../../core/api/http/api-error';
import { LlmMode, LlmSettings, LlmTestResult, Settings } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';

interface LlmPreset {
  name: string;
  baseUrl: string;
  model: string;
  /** Ключ, который не секретен (для локальных серверов). */
  key?: string;
  hint: string;
}

/** Готовые настройки популярных OpenAI-совместимых API. */
const PRESETS: LlmPreset[] = [
  {
    name: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    model: 'qwen/qwen3-8b',
    key: 'lm-studio',
    hint: 'Модель на вашем компьютере. Работает, когда TRINITY запущен у вас локально: в LM Studio включите Developer → Start Server и впишите ID загруженной модели.',
  },
  {
    name: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    key: 'ollama',
    hint: 'Модель на вашем компьютере через Ollama. Работает, когда TRINITY запущен у вас локально.',
  },
  {
    name: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-3.5-flash-lite',
    hint: 'Бесплатный ключ — в Google AI Studio (aistudio.google.com → Get API key).',
  },
  {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: 'Ключ — на platform.openai.com → API keys.',
  },
];

/** «Модель ИИ»: ключ TRINITY или свой OpenAI-совместимый ключ. Ключ никогда не показывается обратно. */
@Component({
  selector: 'app-llm-section',
  template: `
    <section class="section" aria-labelledby="llm-title">
      <div>
        <h2 id="llm-title" class="title">Модель ИИ</h2>
        <p class="desc">На чём агенты пишут план, код и отчёт.</p>
      </div>

      <div class="modes" role="radiogroup" aria-label="Источник модели">
        <label class="mode" [class.is-active]="mode() === 'server'">
          <input type="radio" name="llm-mode" value="server" [checked]="mode() === 'server'" (change)="mode.set('server')" />
          <span><b>Ключ TRINITY</b><small>Ничего настраивать не нужно, есть дневной лимит запусков</small></span>
        </label>
        <label class="mode" [class.is-active]="mode() === 'own'">
          <input type="radio" name="llm-mode" value="own" [checked]="mode() === 'own'" (change)="mode.set('own')" />
          <span><b>Свой ключ</b><small>Любой OpenAI-совместимый API, без лимита</small></span>
        </label>
      </div>

      @if (mode() === 'own') {
        <div class="presets" role="group" aria-label="Готовые настройки">
          <span class="presets__label">Заполнить:</span>
          @for (p of presets; track p.name) {
            <button type="button" class="chip" [title]="p.hint" (click)="applyPreset(p)">{{ p.name }}</button>
          }
        </div>
        @if (presetHint(); as h) {
          <p class="hint">{{ h }}</p>
        }
        <div class="grid">
          <label class="field">
            <span class="field__label">Base URL</span>
            <input class="input" name="baseUrl" placeholder="https://api.openai.com/v1" autocomplete="off"
                   [value]="baseUrl()" (input)="baseUrl.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span class="field__label">Модель</span>
            <input class="input" name="model" placeholder="gpt-4o-mini" autocomplete="off"
                   [value]="model()" (input)="model.set($any($event.target).value)" />
          </label>
        </div>
        <label class="field">
          <span class="field__label">
            API-ключ
            @if (llm().hasKey) {
              <span class="saved">✓ ключ сохранён</span>
            }
          </span>
          <input class="input" type="password" name="apiKey" autocomplete="new-password"
                 [placeholder]="llm().hasKey ? 'Оставьте пустым, чтобы не менять' : 'sk-…'"
                 [value]="apiKey()" (input)="apiKey.set($any($event.target).value)" />
          <span class="hint">Ключ хранится на сервере в зашифрованном виде и больше не показывается.</span>
        </label>
      }

      @if (local()) {
        <p class="note">Локальный режим: агенты работают по сценариям в браузере, ключ не используется.</p>
      }
      @if (error(); as e) {
        <p class="status status--error" role="alert">{{ e }}</p>
      }
      @if (test(); as t) {
        <p class="status" [class.status--ok]="t.ok" [class.status--error]="!t.ok" role="status">
          {{ t.ok ? '✓' : '✕' }} {{ t.message }}@if (t.model) { · {{ t.model }} }
        </p>
      }

      <div class="row">
        <button type="button" class="btn btn--primary" [disabled]="busy() || !valid()" (click)="save()">Сохранить</button>
        <button type="button" class="btn btn--outline" [disabled]="busy()" (click)="check()">Проверить подключение</button>
      </div>
    </section>
  `,
  styleUrl: './settings-section.scss',
  styles: `
    .modes {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-3);
    }
    .mode {
      display: flex;
      gap: var(--sp-3);
      padding: var(--sp-4);
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      cursor: pointer;
      transition: border-color var(--dur-fast) ease;
      &.is-active {
        border-color: var(--color-primary);
        background: var(--color-surface-soft);
      }
      input {
        accent-color: var(--color-primary);
      }
      span {
        display: flex;
        flex-direction: column;
        gap: var(--sp-1);
      }
      b {
        color: var(--color-text-strong);
      }
      small {
        font-size: var(--fs-sm);
        color: var(--color-text-muted);
      }
    }
    .presets {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-2);
      &__label {
        font-size: var(--fs-sm);
        color: var(--color-text-muted);
      }
      .chip {
        cursor: pointer;
      }
    }
    .field__label {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    @media (max-width: 640px) {
      .modes {
        grid-template-columns: 1fr;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LlmSectionComponent {
  readonly llm = input.required<LlmSettings>();
  readonly local = input(false);
  readonly changed = output<Settings>();

  private readonly api = inject(SettingsApi);
  private readonly toast = inject(ToastService);

  protected readonly mode = signal<LlmMode>('server');
  protected readonly baseUrl = signal('');
  protected readonly model = signal('');
  protected readonly apiKey = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly test = signal<LlmTestResult | null>(null);
  protected readonly presets = PRESETS;
  protected readonly presetHint = signal<string | null>(null);

  protected readonly valid = computed(() => {
    if (this.mode() === 'server') return true;
    return /^https?:\/\/\S+$/.test(this.baseUrl().trim()) && !!this.model().trim() && (this.llm().hasKey || !!this.apiKey());
  });

  constructor() {
    // Пришли сохранённые настройки — заполняем форму.
    effect(() => {
      const l = this.llm();
      this.mode.set(l.mode);
      this.baseUrl.set(l.baseUrl ?? '');
      this.model.set(l.model ?? '');
      this.apiKey.set('');
    });
  }

  protected applyPreset(p: LlmPreset): void {
    this.baseUrl.set(p.baseUrl);
    this.model.set(p.model);
    this.apiKey.set(p.key ?? '');
    this.presetHint.set(p.hint);
    this.test.set(null);
  }

  protected save(): void {
    const own = this.mode() === 'own';
    this.run(
      this.api.updateLlm({
        mode: this.mode(),
        ...(own ? { baseUrl: this.baseUrl().trim(), model: this.model().trim() } : {}),
        ...(own && this.apiKey() ? { apiKey: this.apiKey() } : {}),
      }),
      (s) => {
        this.changed.emit(s);
        this.toast.show('Настройки модели сохранены', 'success');
      },
    );
  }

  protected check(): void {
    this.test.set(null);
    this.run(this.api.testLlm(), (r) => this.test.set(r));
  }

  private run<T>(req: Observable<T>, done: (v: T) => void): void {
    this.busy.set(true);
    this.error.set(null);
    req.subscribe({
      next: (v) => {
        this.busy.set(false);
        done(v);
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(e));
      },
    });
  }
}
