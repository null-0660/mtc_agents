import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { ArchitectureDiagramComponent } from './architecture-diagram.component';
import { ARCH_NODES, ARCH_ROUTES, NODE_TITLE, NodeId, RouteId } from './architecture.data';

const STEP_MS = 1500;

/**
 * Экран «Architecture»: фильтр маршрутов, схема, панель выбранного компонента,
 * блок «Маршрут» с шагами. Используется и на лендинге, и в рабочем пространстве.
 */
@Component({
  selector: 'app-architecture-view',
  imports: [ArchitectureDiagramComponent],
  templateUrl: './architecture-view.component.html',
  styleUrl: './architecture-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArchitectureViewComponent {
  /** compact — в workspace (без большого отступа сверху). */
  readonly compact = input(false);

  protected readonly routes = ARCH_ROUTES;
  protected readonly titles = NODE_TITLE;
  protected readonly routeId = signal<RouteId>('ml_engineer');
  protected readonly selectedId = signal<NodeId>('ml_engineer');
  protected readonly step = signal(0);

  protected readonly route = computed(() => ARCH_ROUTES.find((r) => r.id === this.routeId())!);
  protected readonly node = computed(() => ARCH_NODES.find((n) => n.id === this.selectedId())!);

  constructor() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      const timer = setInterval(() => this.step.update((s) => (s + 1) % this.route().hops.length), STEP_MS);
      inject(DestroyRef).onDestroy(() => clearInterval(timer));
    }
  }

  protected pickRoute(id: RouteId): void {
    this.routeId.set(id);
    this.step.set(0);
    this.selectedId.set(id === 'full' ? 'orchestrator' : id);
  }

  protected select(id: NodeId): void {
    this.selectedId.set(id);
  }
}
