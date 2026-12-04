import { Injectable, signal } from '@angular/core';
import type { AgentId } from '../core/models';
import type { FlowHandle, FlowPoint, TetraScene } from './tetra-scene';
import type { TetraPoseName } from './tetra-poses';

/**
 * Связь страниц со сценой. Провайдится в компоненте-владельце canvas
 * (LandingShell, ChatPage), дочерние страницы инжектят его и командуют:
 * поза, подсветка агента, анимация потока задачи.
 */
@Injectable()
export class TetraController {
  readonly pose = signal<TetraPoseName>('hero');
  readonly highlight = signal<AgentId | null>(null);
  /** Передача текущей задачи (from → to); null — фоновая анимация. */
  readonly focus = signal<{ from: AgentId; to: AgentId } | null>(null);
  readonly autoRotate = signal(true);
  /** Камера внутри тетраэдра — страница прячет контент. */
  readonly inside = signal(false);

  private scene: TetraScene | null = null;
  private flowHandle: FlowHandle | null = null;

  attach(scene: TetraScene): void {
    this.scene = scene;
  }

  detach(): void {
    this.stopFlow();
    this.scene = null;
  }

  /** Возвращает true, если анимация дошла до конца (false — отменена или сцены нет). */
  flow(path: FlowPoint[], segMs?: number): Promise<boolean> {
    if (!this.scene) return Promise.resolve(false);
    this.flowHandle = this.scene.flow(path, segMs);
    return this.flowHandle.done;
  }

  stopFlow(): void {
    this.flowHandle?.cancel();
    this.flowHandle = null;
  }

  /** Вылететь из тетраэдра (переход на другую страницу и т.п.). */
  exitInside(): void {
    this.scene?.exit();
  }

  reset(): void {
    this.stopFlow();
    this.exitInside();
    this.highlight.set(null);
    this.focus.set(null);
    this.autoRotate.set(true);
  }
}
