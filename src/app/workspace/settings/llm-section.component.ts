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
  /** Модель на компьютере пользователя: доступна, только когда TRINITY запущен у него. */
  onDevice?: boolean;
  hint: string;
}

/** Инструкция: как запустить TRINITY у себя и подключить модель с компьютера. */
const LOCAL_GUIDE_URL = 'https://github.com/null-0660/mtc_agents/blob/frontend/docs/LOCAL_MODEL.md';
/** Архив ветки с сервером TRINITY и файлом запуска TRINITY.cmd. */
const LOCAL_ZIP_URL = 'https://github.com/null-0660/mtc_agents/archive/refs/heads/backend.zip';

function isPrivateUrl(raw: string): boolean {
  let host: string;
  try {
    host = new URL(raw.trim()).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    /^(127|10)\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** Готовые настройки популярных OpenAI-совместимых API. */
const PRESETS: LlmPreset[] = [
  {
    name: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    model: 'qwen/qwen3-8b',
    key: 'lm-studio',
    onDevice: true,
    hint: 'Обычно не нужно: если в LM Studio запущен сервер (Developer → Start Server), «Ключ TRINITY» уже работает на нём. Здесь — чтобы выбрать другую модель: впишите её ID.',
  },
  {
    name: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    key: 'ollama',
    onDevice: true,
    hint: 'Обычно не нужно: если Ollama запущена, «Ключ TRINITY» уже работает на ней. Здесь — чтобы выбрать другую модель: имя из ollama list (нужна поддержка tools).',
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
          <span>
            <b>Ключ TRINITY</b>
            @if (llm().serverLocal; as where) {
              <small>Модель на этом компьютере ({{ where }}): {{ serverModel() }}. Без лимита запусков</small>
            } @else if (llm().localModels && !llm().hasKey) {
              <small>Запустите LM Studio (Developer → Start Server) или Ollama — модель подключится сама</small>
            } @else {
              <small>Ничего настраивать не нужно, есть дневной лимит запусков</small>
            }
          </span>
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
        @if (onDeviceBlocked()) {
          <div class="device" role="note">
            <b>Модель с вашего компьютера здесь не подключить</b>
            <p>
              Этот сайт работает в интернете и не видит ваш компьютер. Чтобы агенты работали на LM Studio или Ollama,
              запустите TRINITY у себя: скачайте <a [href]="zipUrl" rel="noopener">архив</a>, распакуйте и дважды щёлкните
              <code>TRINITY.cmd</code> — модель подключится сама, ничего настраивать не нужно.
              <a [href]="guideUrl" target="_blank" rel="noopener">Подробная инструкция</a>
            </p>
            <p>Здесь, на сайте, выберите «Ключ TRINITY» или ключ облачной модели — например, бесплатный Gemini.</p>
          </div>
        } @else if (presetHint(); as h) {
          <p class="hint">{{ h }}</p>
        }
        <div class="grid">
          <label class="field">
            <span class="field__label">Base URL</span>
            <input class="input" name="baseUrl" placeholder="https://api.openai.com/v1" autocomplete="off"
                   [value]="baseUrl()" (input)="setBaseUrl($any($event.target).value)" />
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
    .device {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      padding: var(--sp-4);
      border: 1px solid var(--color-border);
      border-radius: var(--r-md);
      background: var(--color-surface-soft);
      font-size: var(--fs-sm);
      color: var(--color-text-muted);
      b {
        color: var(--color-text-strong);
      }
      p {
        margin: 0;
      }
      a {
        color: var(--color-text-strong);
        text-decoration: underline;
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
  protected readonly guideUrl = LOCAL_GUIDE_URL;
  protected readonly zipUrl = LOCAL_ZIP_URL;
  /** Нажата кнопка LM Studio / Ollama на сайте в интернете. */
  private readonly devicePresetPicked = signal(false);

  /** Сайт в интернете (сервер не видит компьютер пользователя). В браузерном режиме проверки нет. */
  private readonly hosted = computed(() => this.llm().localModels === false);
  /** Пользователь пытается подключить модель со своего компьютера там, где это невозможно. */
  protected readonly onDeviceBlocked = computed(
    () => this.hosted() && (this.devicePresetPicked() || isPrivateUrl(this.baseUrl())),
  );
  protected readonly serverModel = computed(() => this.llm().model);

  protected readonly valid = computed(() => {
    if (this.mode() === 'server') return true;
    if (this.onDeviceBlocked()) return false;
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
    this.test.set(null);
    this.error.set(null);
    if (p.onDevice && this.hosted()) {
      // Адрес localhost на сайте в интернете не сработает — объясняем, как запустить TRINITY у себя
      this.devicePresetPicked.set(true);
      this.presetHint.set(null);
      return;
    }
    this.devicePresetPicked.set(false);
    this.baseUrl.set(p.baseUrl);
    this.model.set(p.model);
    this.apiKey.set(p.key ?? '');
    this.presetHint.set(p.hint);
    this.test.set(null);
  }

  protected setBaseUrl(v: string): void {
    this.baseUrl.set(v);
    this.devicePresetPicked.set(false);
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
