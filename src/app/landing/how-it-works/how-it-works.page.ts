import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { AgentType } from '../../core/models';
import { AGENT_PROFILES } from '../../core/data/agents.data';
import { TASK_SUGGESTIONS } from '../../core/data/seed-tasks';
import { routeAgent } from '../../core/data/playbooks';
import { TetraController } from '../../three/tetra-controller.service';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { SplitDirective } from '../../shared/motion/split.directive';
import { TetraSectionDirective } from '../shared/tetra-section.directive';
import { FlowStep, FlowStepComponent } from './flow-step.component';

type RunState = 'idle' | 'running' | 'done';

/**
 * «Как это работает»: тетраэдр слева, справа — шаги.
 * Задача приходит в Orchestrator → подсвечивается агент → результат → Human Review.
 */
@Component({
  selector: 'app-how-it-works-page',
  imports: [FlowStepComponent, TetraSectionDirective, RevealDirective, SplitDirective],
  templateUrl: './how-it-works.page.html',
  styleUrl: './how-it-works.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HowItWorksPage {
  private readonly tetra = inject(TetraController);

  protected readonly examples = TASK_SUGGESTIONS.map((s) => ({ ...s, agent: routeAgent(s.title) }));
  protected readonly selected = signal(0);
  protected readonly state = signal<RunState>('idle');
  /** Индекс активного шага (-1 — не начато). */
  protected readonly active = signal(-1);

  protected readonly agent = computed<AgentType>(() => this.examples[this.selected()].agent);
  protected readonly steps = computed<FlowStep[]>(() => {
    const a = AGENT_PROFILES[this.agent()].name;
    return [
      { title: 'Задача приходит в Orchestrator', text: 'Читает задачу и базу знаний, выбирает нужного агента.', done: 'Агент выбран' },
      { title: `Orchestrator → ${a}`, text: 'Передаёт задачу и контекст из базы знаний: таблицы, правила качества, витрины, модели.', done: 'Задача передана' },
      { title: `${a} работает`, text: 'План → код → тесты → коммит в GitHub. Всё видно по шагам.', done: 'Тесты ✓ 6/6' },
      { title: 'Результат', text: 'Отчёт с выводами и ссылкой на коммит, статус «Готово к проверке».', done: 'Отчёт готов' },
      { title: 'Human Review', text: 'Человек жмёт «Принять» или «Вернуть на доработку» с комментарием.', done: 'Принято' },
    ];
  });

  private runId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
  }

  protected pick(i: number): void {
    if (this.state() === 'running') return;
    this.selected.set(i);
    this.reset();
  }

  protected async run(): Promise<void> {
    this.reset();
    const id = ++this.runId;
    const agent = this.agent();
    const alive = () => id === this.runId;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    this.state.set('running');
    this.tetra.autoRotate.set(false);
    await wait(500);

    const script: (() => Promise<unknown>)[] = [
      async () => {
        this.tetra.highlight.set('orchestrator');
        await this.tetra.flow(['in', 'orchestrator'], 1100);
      },
      async () => {
        await this.tetra.flow(['orchestrator', agent], 1100);
        this.tetra.highlight.set(agent);
      },
      () => wait(1800),
      async () => {
        await this.tetra.flow([agent, 'orchestrator'], 1000);
        this.tetra.highlight.set('orchestrator');
      },
      async () => {
        await this.tetra.flow(['orchestrator', 'out'], 1100);
        this.tetra.highlight.set(null);
      },
    ];

    for (let i = 0; i < script.length; i++) {
      if (!alive()) return;
      this.active.set(i);
      await script[i]();
      if (!alive()) return;
      await wait(250);
    }
    this.active.set(script.length);
    this.state.set('done');
    this.tetra.autoRotate.set(true);
  }

  protected reset(): void {
    this.runId++;
    this.tetra.reset();
    this.active.set(-1);
    this.state.set('idle');
  }
}
