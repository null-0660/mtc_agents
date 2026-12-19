import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { TaskApi } from '../../core/api';
import { AGENT_IDS, AgentStep, TaskComment } from '../../core/models';
import { orchestratorIntent } from '../../core/utils/orchestrator-intent';
import { ToastService } from '../../core/services/toast.service';
import { StampPipe } from '../../shared/pipes';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { TetraController } from '../../three/tetra-controller.service';
import { ComposerComponent, ComposerSubmit } from './composer.component';
import { ResultCardComponent } from './result-card.component';
import { StepMessageComponent } from './step-message.component';
import { AgentNoteComponent } from './agent-note.component';

type Item =
  | { kind: 'feed'; at: string; steps: AgentStep[] }
  | { kind: 'comment'; at: string; comment: TaskComment }
  | { kind: 'result'; at: string };

/** Шаги без повторов: одинаковый шаг подряд (тот же тип, заголовок и текст) показывается один раз. */
function uniqueSteps(steps: AgentStep[]): AgentStep[] {
  const out: AgentStep[] = [];
  for (const s of steps) {
    if (s.state === 'pending' || !s.startedAt) continue;
    const prev = out.at(-1);
    if (prev && prev.kind === s.kind && prev.title === s.title && prev.detail === s.detail) {
      out[out.length - 1] = s; // оставляем последнее состояние
      continue;
    }
    out.push(s);
  }
  return out;
}

/** Разговор по задаче: запрос, шаги агентов в реальном времени, результат, решения человека. */
@Component({
  selector: 'app-chat-thread',
  imports: [
    RouterLink,
    StampPipe,
    StatusBadgeComponent,
    ComposerComponent,
    ResultCardComponent,
    StepMessageComponent,
    AgentNoteComponent,
  ],
  templateUrl: './chat-thread.component.html',
  styleUrl: './chat-thread.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatThreadComponent {
  /** :id из маршрута (withComponentInputBinding). */
  readonly id = input.required<string>();

  private readonly api = inject(TaskApi);
  private readonly toast = inject(ToastService);
  private readonly tetra = inject(TetraController);
  private readonly router = inject(Router);
  /** Задан вопрос Orchestrator — ждём ответ (он придёт комментарием). */
  protected readonly waiting = signal(false);
  private readonly injector = inject(Injector);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  protected readonly task = toSignal(toObservable(this.id).pipe(switchMap((id) => this.api.get(id))));

  protected readonly items = computed<Item[]>(() => {
    const t = this.task();
    if (!t) return [];
    const items: Item[] = [];
    const steps = uniqueSteps(t.steps);
    if (steps.length) items.push({ kind: 'feed', at: steps[0].startedAt!, steps });
    // Сообщение агента, повторяющее шаг ленты («Нужна помощь человека» и т.п.), не дублируем
    const said = new Set(steps.flatMap((s) => [s.title.trim(), s.detail.trim()]));
    for (const c of t.comments) {
      if (this.isAgent(c.created.by.id) && said.has(c.text.trim())) continue;
      items.push({ kind: 'comment', at: c.created.at, comment: c });
    }
    if (t.status === 'review' || t.status === 'accepted' || (t.status === 'rework' && t.report)) {
      items.push({ kind: 'result', at: t.steps.at(-1)?.finishedAt ?? t.updatedAt });
    }
    return items.sort((a, b) => a.at.localeCompare(b.at));
  });

  /** Лента агента: пока он работает — раскрыта, после — свёрнута (можно раскрыть). */
  private readonly feedToggle = signal<boolean | null>(null);
  protected readonly feedOpen = computed(() => this.feedToggle() ?? this.task()?.status === 'in_progress');

  protected toggleFeed(): void {
    this.feedToggle.set(!this.feedOpen());
  }

  protected readonly testsProgress = computed(() => {
    const t = this.task();
    return t ? `тесты ${t.tests.length}/6` : '';
  });

  constructor() {
    // Пока задача в работе: подсвечиваем исполнителя и показываем только её передачу.
    // Задача завершена — подсветка и фокус снимаются.
    effect(() => {
      const t = this.task();
      if (t?.status !== 'in_progress') {
        this.tetra.highlight.set(null);
        this.tetra.focus.set(null);
        return;
      }
      const active = t.steps.find((s) => s.state !== 'done');
      const agent = t.agent ?? t.requestedAgent;
      this.tetra.highlight.set(active?.agent ?? agent ?? 'orchestrator');
      if (!agent) {
        this.tetra.focus.set(null);
      } else if (active?.kind === 'ready') {
        // агент сдаёт результат — импульсы обратно к Orchestrator
        this.tetra.focus.set({ from: agent, to: 'orchestrator' });
      } else {
        this.tetra.focus.set({ from: 'orchestrator', to: agent });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.tetra.highlight.set(null);
      this.tetra.focus.set(null);
    });

    // Автопрокрутка вниз при новых сообщениях.
    // При открытии чата — сразу вниз (и ещё раз после анимаций появления), дальше — плавно.
    let shownId: string | null = null;
    afterRenderEffect(() => {
      this.items();
      const el = this.scroller()?.nativeElement;
      if (!el) return;
      const first = shownId !== this.id();
      shownId = this.id();
      el.scrollTo({ top: el.scrollHeight, behavior: first ? 'instant' : 'smooth' });
      if (first) setTimeout(() => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }), 450);
    });
  }

  protected isAgent(id: string): boolean {
    return (AGENT_IDS as readonly string[]).includes(id);
  }

  protected send(e: ComposerSubmit): void {
    const text = e.attachment ? `${e.text}\n📎 ${e.attachment}` : e.text;
    const before = this.task()?.comments.length ?? 0;
    const asks = this.task()?.status !== 'in_progress' && orchestratorIntent(e.text) === 'chat';
    this.api.addComment(this.id(), text).subscribe(() => {
      if (!asks) return;
      this.waiting.set(true);
      // «Думает…» — пока не появится ответ (комментарий после нашего), не дольше 2 минут
      const stop = setTimeout(() => this.waiting.set(false), 120_000);
      const check = effect(
        () => {
          if ((this.task()?.comments.length ?? 0) > before + 1) {
            this.waiting.set(false);
            clearTimeout(stop);
            check.destroy();
          }
        },
        { injector: this.injector },
      );
    });
  }

  protected remove(): void {
    const t = this.task();
    if (!t || !confirm(`Удалить чат «${t.title}»? Задача исчезнет из TRINITY; Issue в GitHub останется.`)) return;
    this.api.remove(t.id).subscribe({
      next: () => {
        this.toast.show('Чат удалён', 'success');
        this.router.navigate(['/workspace/chat']);
      },
      error: (e: Error) => this.toast.show(e.message, 'error'),
    });
  }

  protected accept(): void {
    this.api.accept(this.id()).subscribe(() => this.toast.show('Задача принята', 'success'));
  }

  protected rework(comment: string): void {
    this.api.requestRework(this.id(), comment).subscribe(() => this.toast.show('Вернули на доработку', 'success'));
  }

  protected run(): void {
    // Ошибки (в т.ч. лимит запусков 402/429) показывает apiErrorInterceptor.
    this.api.run(this.id()).subscribe({ error: () => undefined });
  }
}
