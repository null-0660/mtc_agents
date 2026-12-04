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
      const mobile = this.mobileNow();
      this.scene?.setPose(resolvePose(name, mobile));
      this.scene?.setDunes(DUNES[name] ?? 0);
    });
    // Сигналы читаем до проверки сцены — иначе, пока сцены нет, эффект ни на что не подпишется.
    effect(() => {
      const id = this.ctrl.highlight();
      this.scene?.setHighlight(id);
    });
    effect(() => {
      const focus = this.ctrl.focus();
      this.scene?.setFocus(focus);
    });
    effect(() => {
      const on = this.ctrl.autoRotate();
      this.scene?.setAutoRotate(on);
    });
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
      if (hidden !== this.ctrl.inside()) {
        this.ctrl.inside.set(hidden);
        document.documentElement.classList.toggle('tetra-inside', hidden);
      }
      const info = e > 0.35;
      if (info !== this.infoShown()) this.infoShown.set(info);
    };

    const resize = () => scene.resize(el.clientWidth, el.clientHeight);
    resize();
    scene.setPose(resolvePose(this.ctrl.pose(), this.mobile), true);
    scene.setDunes(DUNES[this.ctrl.pose()] ?? 0);
    scene.setHighlight(this.ctrl.highlight());
    scene.setFocus(this.ctrl.focus());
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

    // Внутри тетраэдра: тянуть — вращать атом, клик — импульс, колесо — масштаб.
    // Выход — двойной клик, Esc, пробел, кнопка «×» или «Назад» в браузере.
    const canEnter = this.labelStyle() === 'pill';
    let enteredAt = 0;
    let atomDrag: { x: number; y: number; moved: number } | null = null;
    let pulseTimer = 0;
    const HISTORY_KEY = 'tetraInside';
    const leave = () => {
      if (!scene.inside || performance.now() - enteredAt < 400) return;
      clearTimeout(pulseTimer);
      scene.exit();
      if ((history.state as Record<string, unknown> | null)?.[HISTORY_KEY]) history.back();
    };
    this.leaveInside = leave;

    const onMove = (e: PointerEvent) => {
      scene.setPointer(e.clientX, e.clientY, el.getBoundingClientRect());
      if (atomDrag) {
        const dx = e.clientX - atomDrag.x;
        const dy = e.clientY - atomDrag.y;
        atomDrag.moved += Math.abs(dx) + Math.abs(dy);
        atomDrag.x = e.clientX;
        atomDrag.y = e.clientY;
        scene.atomDragBy(dx, dy);
        return;
      }
      if (scene.inside) {
        if (e.pointerType === 'mouse') setCursor(isInteractive(e.target) ? '' : 'grab');
        return;
      }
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
    const onDbl = (e: MouseEvent) => {
      if (isInteractive(e.target)) return;
      if (scene.inside) {
        clearTimeout(pulseTimer); // второй клик двойного клика — не импульс
        leave();
        return;
      }
      if (!canEnter) return;
      if (!scene.hitTest(e.clientX, e.clientY, el.getBoundingClientRect(), true)) return;
      window.getSelection()?.removeAllRanges();
      enteredAt = performance.now();
      scene.enter();
      history.pushState({ ...(history.state ?? {}), [HISTORY_KEY]: true }, '');
    };
    const onPop = () => {
      if (scene.inside) scene.exit();
    };
    const onWheel = (e: WheelEvent) => {
      if (!scene.inside) return;
      e.preventDefault();
      scene.atomZoom(e.deltaY);
    };
    const ARROWS: Record<string, [number, number]> = {
      ArrowUp: [-1.6, 0],
      ArrowDown: [1.6, 0],
      ArrowLeft: [0, -1.6],
      ArrowRight: [0, 1.6],
    };
    const onKey = (e: KeyboardEvent) => {
      if (!scene.inside || isInteractive(e.target)) return;
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Backspace') {
        e.preventDefault();
        leave();
      } else if (ARROWS[e.key]) {
        e.preventDefault();
        scene.atomSpin(...ARROWS[e.key]);
      } else if (['PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (scene.inside) {
        if (e.button !== 0 || isInteractive(e.target)) return;
        e.preventDefault();
        atomDrag = { x: e.clientX, y: e.clientY, moved: 0 };
        scene.atomDragStart();
        setCursor('grabbing');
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
    const onUp = (e: PointerEvent) => {
      if (atomDrag) {
        const click = atomDrag.moved < 5;
        atomDrag = null;
        scene.atomDragEnd();
        setCursor(e.pointerType === 'mouse' ? 'grab' : '');
        // Импульс чуть позже — чтобы двойной клик (выход) его не запускал.
        if (click) {
          clearTimeout(pulseTimer);
          pulseTimer = window.setTimeout(() => scene.atomPulse(), 260);
        }
        return;
      }
      if (!drag) return;
      const click = drag.moved < 5;
      scene.endDrag();
      if (click && drag.id) scene.poke(drag.id);
      drag = null;
      setCursor('');
    };
    const onLeave = () => {
      scene.clearPointer();
      if (!drag && !atomDrag) setCursor('');
    };
    let lastY = window.scrollY;
    const onScroll = () => {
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
    window.addEventListener('popstate', onPop);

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
      window.removeEventListener('popstate', onPop);
      clearTimeout(pulseTimer);
      document.documentElement.classList.remove('tetra-inside');
      setCursor('');
      mq.removeEventListener('change', onMq);
    };
    scene.start();
    return scene;
  }

  private cleanup: () => void = () => {};
  /** Выйти из тетраэдра (кнопка «×» в инфо). */
  protected leaveInside: () => void = () => {};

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
