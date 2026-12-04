import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ARCH_NODES, ArchNode, INFRA_H, INFRA_W, NodeId } from './architecture.data';

interface Line {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'edge' | 'link';
}

const AGENTS = ARCH_NODES.filter((n) => n.kind === 'agent');
const INFRA = ARCH_NODES.filter((n) => n.kind === 'infra');
const byId = new Map(ARCH_NODES.map((n) => [n.id, n]));

/** Точка подключения линии: центр шара агента или ближайший край блока инфраструктуры. */
function anchor(n: ArchNode, toward: ArchNode): { x: number; y: number } {
  if (n.kind === 'agent') return { x: n.x, y: n.y };
  const left = n.x < 360;
  return { x: left ? n.x + INFRA_W : n.x, y: n.y + INFRA_H / 2 + (toward.y > n.y + INFRA_H ? 6 : 0) };
}

function line(a: NodeId, b: NodeId, kind: Line['kind']): Line {
  const na = byId.get(a)!;
  const nb = byId.get(b)!;
  const p = anchor(na, nb);
  const q = anchor(nb, na);
  return { key: `${a}-${b}`, x1: p.x, y1: p.y, x2: q.x, y2: q.y, kind };
}

const EDGES: Line[] = [];
for (let i = 0; i < AGENTS.length; i++)
  for (let j = i + 1; j < AGENTS.length; j++) EDGES.push(line(AGENTS[i].id, AGENTS[j].id, 'edge'));

/** Базовые (приглушённые) связи инфраструктуры с тетраэдром. */
const BASE_LINKS: Line[] = [
  line('task_tracker', 'orchestrator', 'link'),
  line('human_review', 'orchestrator', 'link'),
  line('knowledge_base', 'analyst', 'link'),
  line('database', 'analyst', 'link'),
  line('repository', 'data_engineer', 'link'),
  line('execution', 'ml_engineer', 'link'),
];

/** SVG-схема: 6 блоков инфраструктуры вокруг тетраэдра агентов. */
@Component({
  selector: 'app-architecture-diagram',
  templateUrl: './architecture-diagram.component.html',
  styleUrl: './architecture-diagram.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArchitectureDiagramComponent {
  readonly hops = input<[NodeId, NodeId][]>([]);
  /** Индекс текущего шага маршрута (подсвечивается сильнее). */
  readonly current = input(-1);
  readonly selected = input<NodeId | null>(null);
  readonly select = output<NodeId>();

  protected readonly agents = AGENTS;
  protected readonly infra = INFRA;
  protected readonly edges = EDGES;
  protected readonly baseLinks = BASE_LINKS;
  protected readonly W = INFRA_W;
  protected readonly H = INFRA_H;

  protected readonly routeLines = computed(() => this.hops().map(([a, b]) => line(a, b, 'link')));
  protected readonly active = computed(() => new Set(this.hops().flat()));
  protected readonly agentClass = (id: NodeId) => `agent--${id.replace('_', '-')}`;
}
