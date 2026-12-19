import { computed, ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { AGENT_TYPES, AgentType } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';

export interface ComposerSubmit {
  text: string;
  agent: AgentType | null;
  attachment: string | null;
}

/** Поле ввода задачи: «+ Файл», «Все агенты ▾», «Авто», Enter — отправить. */
@Component({
  selector: 'app-composer',
  templateUrl: './composer.component.html',
  styleUrl: './composer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerComponent {
  readonly placeholder = input('Опишите задачу — команда TRINITY поможет её решить');
  /** Показывать выбор агента (только для новой задачи). */
  readonly pickAgent = input(true);
  readonly disabled = input(false);
  readonly submitted = output<ComposerSubmit>();

  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('ta');

  protected readonly agents = AGENT_TYPES.map((a) => AGENT_PROFILES[a]);
  protected readonly text = signal('');
  protected readonly commands = [
    { cmd: '/вопрос', hint: 'спросить Orchestrator, задача не создаётся' },
    { cmd: '/задача', hint: 'сразу поставить задачу агенту' },
  ];
  /** Подсказка команд, пока набирается «/…» без пробела. */
  protected readonly commandsOpen = computed(() => /^\/[^\s]*$/.test(this.text()));
  protected readonly agent = signal<AgentType | null>(null);
  protected readonly attachment = signal<string | null>(null);

  /** Подставить текст (подсказки «С чего начнём?»). */
  fill(text: string): void {
    this.text.set(text);
    const el = this.textarea().nativeElement;
    el.focus();
    queueMicrotask(() => el.setSelectionRange(text.length, text.length));
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.send();
    }
  }

  protected onFile(e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0];
    this.attachment.set(f ? f.name : null);
  }

  protected send(): void {
    const text = this.text().trim();
    if (!text || this.disabled()) return;
    this.submitted.emit({ text, agent: this.agent(), attachment: this.attachment() });
    this.text.set('');
    // Если Enter нажат сразу после ввода, привязка [value] могла ещё не обновиться — чистим поле напрямую
    this.textarea().nativeElement.value = '';
    this.attachment.set(null);
  }
}
