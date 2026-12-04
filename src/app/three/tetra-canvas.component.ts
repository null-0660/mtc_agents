import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { AGENT_IDS, AgentId } from '../core/models';
import { AGENT_PROFILES } from '../core/data/agents.data';
import { readCssColor } from './css-color';
import { TetraController } from './tetra-controller.service';
import { TetraInsideInfoComponent } from './tetra-inside-info.component';
import { TetraPoseName, resolvePose } from './tetra-poses';
import { ProjectedVertex, TetraScene } from './tetra-scene';

/** Интро-оборот один раз за заход на сайт. */
let introPlayed = false;

const MOBILE_QUERY = '(max-width: 768px), (pointer: coarse)';

/** Где видны дюны: на главном экране и в финальном CTA. */
const DUNES: Partial<Record<TetraPoseName, number>> = { hero: 1, cta: 0.7 };

@Component({
  selector: 'app-tetra-canvas',
  templateUrl: './tetra-canvas.component.html',
  styleUrl: './tetra-canvas.component.scss',
  imports: [TetraInsideInfoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-hidden]': '!visible()', '[class.labels-box]': 'labelStyle() === "box"' },
})
export class TetraCanvasComponent {
  /** 'pill' — подписи как на лендинге, 'box' — как в чате (крупнее, на светлом фоне). */
  readonly labelStyle = input<'pill' | 'box'>('pill');

  private readonly ctrl = inject(TetraController);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly labelEls = viewChildren<ElementRef<HTMLElement>>('label');

  protected readonly agents = AGENT_IDS.map((id) => AGENT_PROFILES[id]);
  protected readonly hovered = signal<AgentId | null>(null);
  protected readonly visible = signal(true);
  protected readonly highlight = this.ctrl.highlight;
  /** Камера долетела внутрь — показываем инфо. */
  protected readonly infoShown = signal(false);

  private scene: TetraScene | null = null;
  private mobile = false;
  private readonly mobileNow = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const scene = this.createScene();
      destroyRef.onDestroy(() => {
        this.cleanup();
        this.ctrl.detach();
        scene.dispose();
        this.scene = null;
      });
    });

    effect(() => {
      const name = this.ctrl.pose();
      this.scene?.setPose(resolvePose(name, this.mobileNow()));
      this.scene?.setDunes(DUNES[name] ?? 0);
    });
    effect(() => this.scene?.setHighlight(this.ctrl.highlight()));
    effect(() => this.scene?.setAutoRotate(this.ctrl.autoRotate()));
  }

  private createScene(): TetraScene {
    const el = this.host.nativeElement;
    const mq = matchMedia(MOBILE_QUERY);
    this.mobile = mq.matches;
    this.mobileNow.set(this.mobile);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new TetraScene(this.canvas().nativeElement, {
      mobile: this.mobile,
      reducedMotion,
      playIntro: !introPlayed,
      atmosphere: this.labelStyle() === 'pill',
      colors: {
        vertices: {
          orchestrator: readCssColor('--agent-orchestrator'),
          analyst: readCssColor('--agent-analyst'),
          data_engineer: readCssColor('--agent-data-engineer'),
          ml_engineer: readCssColor('--agent-ml-engineer'),
        },
        edge: readCssColor('--tetra-edge'),
        glow: readCssColor('--tetra-glow'),
        light: readCssColor('--c-white'),
        glass: readCssColor('--tetra-glass'),
        bg: readCssColor('--color-bg'),
      },
    });
    introPlayed = true;
    this.scene = scene;
    this.ctrl.attach(scene);

    scene.onFrame = (v, visible) => this.placeLabels(v, visible);
    scene.onHover = (id) => this.hovered.set(id);
    scene.onInside = (e) => {
      el.style.setProperty('--inside', e.toFixed(3));
      const hidden = e > 0.001;
      if (hidden !== this.ctrl.inside()) this.ctrl.inside.set(hidden);
      const info = scene.inside && e > 0.6;
      if (info !== this.infoShown()) this.infoShown.set(info);
    };

    const resize = () => scene.resize(el.clientWidth, el.clientHeight);
    resize();
    scene.setPose(resolvePose(this.ctrl.pose(), this.mobile), true);
    scene.setDunes(DUNES[this.ctrl.pose()] ?? 0);
    scene.setHighlight(this.ctrl.highlight());
    scene.setAutoRotate(this.ctrl.autoRotate());

    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Не рисуем, когда canvas не виден на экране.
    const io = new IntersectionObserver(([entry]) => scene.setActive(entry.isIntersecting));
    io.observe(el);

    // Canvas лежит под контентом — указатель слушаем на окне.
    // Пустое место над тетраэдром можно тянуть (вращение с инерцией), шар — кликнуть.
    const root = document.documentElement;
    let drag: { x: number; y: number; moved: number; id: AgentId | null } | null = null;
    const setCursor = (c: '' | 'grab' | 'grabbing' | 'pointer') => {
      root.classList.toggle('tetra-grab', c === 'grab');
      root.classList.toggle('tetra-grabbing', c === 'grabbing');
      root.classList.toggle('tetra-pointer', c === 'pointer');
    };
    const hit = (e: PointerEvent) =>
      isInteractive(e.target) ? null : scene.hitTest(e.clientX, e.clientY, el.getBoundingClientRect());

    const onMove = (e: PointerEvent) => {
      scene.setPointer(e.clientX, e.clientY, el.getBoundingClientRect());
      if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        drag.x = e.clientX;
        drag.y = e.clientY;
        scene.dragBy(dx, dy);
        return;
      }
      if (e.pointerType !== 'mouse') return;
      const h = hit(e);
      setCursor(!h ? '' : h.kind === 'vertex' ? 'pointer' : 'grab');
    };
    // Двойной клик по тетраэдру — влетаем внутрь; любой клик, скролл или клавиша — вылетаем.
    const canEnter = this.labelStyle() === 'pill';
    let enteredAt = 0;
    const leave = () => {
      if (!scene.inside || performance.now() - enteredAt < 400) return false;
      scene.exit();
      return true;
    };
    const onDbl = (e: MouseEvent) => {
      if (!canEnter || scene.inside || isInteractive(e.target)) return;
      if (!scene.hitTest(e.clientX, e.clientY, el.getBoundingClientRect(), true)) return;
      window.getSelection()?.removeAllRanges();
      enteredAt = performance.now();
      scene.enter();
    };
    const onWheel = (e: WheelEvent) => {
      if (!scene.inside) return;
      e.preventDefault();
      leave();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!scene.inside) return;
      if ([' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) e.preventDefault();
      leave();
    };
    const onDown = (e: PointerEvent) => {
      if (scene.inside) {
        leave();
        return;
      }
      if (e.button !== 0 || e.pointerType !== 'mouse') return;
      const h = hit(e);
      if (!h) return;
      e.preventDefault(); // без выделения текста при перетаскивании
      drag = { x: e.clientX, y: e.clientY, moved: 0, id: h.kind === 'vertex' ? h.id : null };
      scene.beginDrag();
      setCursor('grabbing');
    };
    const onUp = () => {
      if (!drag) return;
      const click = drag.moved < 5;
      scene.endDrag();
      if (click && drag.id) scene.poke(drag.id);
      drag = null;
      setCursor('');
    };
    const onLeave = () => {
      scene.clearPointer();
      if (!drag) setCursor('');
    };
    let lastY = window.scrollY;
    const onScroll = () => {
      if (scene.inside) leave();
      scene.nudge(window.scrollY - lastY);
      lastY = window.scrollY;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('dblclick', onDbl);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);

    const onMq = () => this.mobileNow.set(mq.matches);
    mq.addEventListener('change', onMq);

    this.cleanup = () => {
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('dblclick', onDbl);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      setCursor('');
      mq.removeEventListener('change', onMq);
    };
    scene.start();
    return scene;
  }

  private cleanup: () => void = () => {};

  private placeLabels(v: Record<AgentId, ProjectedVertex>, visible: boolean): void {
    if (visible !== this.visible()) this.visible.set(visible);
    const els = this.labelEls();
    // Сколько сверху занято шапкой (в координатах canvas) — туда подпись не ставим.
    const hostTop = this.host.nativeElement.getBoundingClientRect().top;
    const headerBottom = document.querySelector('app-landing-header .header')?.getBoundingClientRect().bottom ?? 0;
    const safeTop = Math.max(4, headerBottom - hostTop + 6);
    AGENT_IDS.forEach((id, i) => {
      const el = els[i]?.nativeElement;
      if (!el) return;
      const p = v[id];
      const gap = 10;
      // Нет места сверху (вместе с ролью) — переносим подпись под шар.
      const below = p.y - p.r - gap - el.offsetHeight < safeTop;
      el.classList.toggle('is-below', below);
      const y = below ? p.y + p.r + gap : p.y - p.r - gap;
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, ${below ? '0' : '-100%'})`;
      el.style.zIndex = String(100 - Math.round(p.depth * 100));
    });
  }
}

/** Над кнопками, ссылками, полями и модалками тетраэдр не перехватывает указатель. */
function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('a, button, input, textarea, select, label, [role="dialog"], .card, .no-tetra');
}
