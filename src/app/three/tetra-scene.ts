import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AgentId } from '../core/models';
import { SandDunes } from './sand-dunes';
import { TetraCore } from './tetra-core';
import { GlassShell } from './glass-shell';
import type { TetraPose } from './tetra-poses';

export interface TetraColors {
  vertices: Record<AgentId, string>;
  edge: string;
  glow: string;
  light: string;
  glass: string;
  bg: string;
}

export interface TetraSceneOptions {
  mobile: boolean;
  reducedMotion: boolean;
  playIntro: boolean;
  /** Дюны на фоне (лендинг). */
  atmosphere: boolean;
  colors: TetraColors;
}

/** Экранные координаты вершины (px относительно canvas). */
export interface ProjectedVertex {
  x: number;
  y: number;
  /** Радиус шара на экране, px — чтобы ставить подпись над ним. */
  r: number;
  /** 0 — ближе к камере, 1 — дальше (для z-index подписей). */
  depth: number;
}

export type FlowPoint = AgentId | 'in' | 'out';

export interface FlowHandle {
  done: Promise<boolean>;
  cancel(): void;
}

/** Что под указателем: шар агента, «тело» тетраэдра (можно крутить) или пусто. */
export type TetraHit = { kind: 'vertex'; id: AgentId } | { kind: 'body' } | null;

const ORDER: AgentId[] = ['orchestrator', 'analyst', 'data_engineer', 'ml_engineer'];
const EXECUTORS: AgentId[] = ['analyst', 'data_engineer', 'ml_engineer'];
const CIRCUMRADIUS = 1.45;
const SPHERE_R = 0.25;
const EDGE_R = 0.011;
const CAMERA_Z = 8;
const FOV = 35;
const INTRO_MS = 2600;
const IDLE_SPEED = 0.14; // рад/с
const POSE_LAMBDA = 3.2; // скорость сглаживания позы
const MAX_SPIN = 6;

/** Вершины правильного тетраэдра: Orchestrator сверху, Analyst слева-спереди, ML справа-спереди, DE сзади. */
function vertexPositions(): Record<AgentId, Vector3> {
  const r = CIRCUMRADIUS;
  const baseY = -r / 3;
  const ring = (r * Math.sqrt(8)) / 3;
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return new Vector3(Math.cos(a) * ring, baseY, Math.sin(a) * ring);
  };
  return {
    orchestrator: new Vector3(0, r, 0),
    analyst: at(150),
    ml_engineer: at(30),
    data_engineer: at(270),
  };
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const damp = (a: number, b: number, lambda: number, dt: number) => b + (a - b) * Math.exp(-lambda * dt);

/** Мягкое круглое пятно (белое → прозрачное); цвет задаёт материал. */
function glowTexture(size = 128): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Тонкое кольцо — для «волны» при клике и приходе задачи. */
function ringTexture(size = 128): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = size * 0.035;
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

interface Edge {
  mesh: Mesh<CylinderGeometry, MeshBasicMaterial>;
  a: AgentId;
  b: AgentId;
}

interface Pulse {
  sprite: Sprite;
  from: Vector3;
  to: Vector3;
  t: number;
  speed: number;
  size: number;
  /** Ambient-импульсы перезапускаются, разовые (dispatch/poke) — исчезают. */
  ambient: boolean;
  arriveAt: AgentId | null;
}

interface Ripple {
  sprite: Sprite;
  t: number;
  size: number;
}

/**
 * Чистый three.js без Angular: тетраэдр агентов, позы, интерактив (наклон, drag, hover, клик),
 * живые импульсы по рёбрам, поток задачи. Владелец обязан вызвать dispose().
 */
export class TetraScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  /** Позиция/масштаб позы. */
  private readonly poseGroup = new Group();
  /** Наклон за мышью, покачивание. */
  private readonly tiltGroup = new Group();
  /** Вращение вокруг оси. */
  private readonly spinGroup = new Group();
  /** Песок внутри стеклянного тетраэдра. */
  private readonly dunes: SandDunes;
  private readonly tetraNdc = new Vector2();
  /** Ядро внутри — видно, когда камера влетает в тетраэдр. */
  private readonly core: TetraCore;
  private insideWant = false;
  private insideP = 0;
  private lastInsideE = -1;
  /** 0..1 — текущая «глубина» внутри (с easing). */
  private insideE = 0;
  private zoom = 1;
  private zoomWant = 1;
  private lastAtomDrag = 0;
  private readonly insideCenter = new Vector3();
  private readonly camWant = new Vector3();
  private readonly lookTarget = new Vector3();
  private readonly positions = vertexPositions();
  private readonly spheres = new Map<AgentId, Mesh<SphereGeometry, MeshPhysicalMaterial>>();
  private readonly glows = new Map<AgentId, Sprite>();
  private readonly edges: Edge[] = [];
  private readonly accent = new Map<AgentId, Color>();
  private readonly edgeColor: Color;
  private readonly flash = new Map<AgentId, number>(ORDER.map((id) => [id, 0]));
  private readonly appear = new Map<AgentId, number>(ORDER.map((id) => [id, 1]));
  /** Сглаженные масштаб шара и яркость свечения (без учёта интро-«выпрыгивания»). */
  private readonly sScale = new Map<AgentId, number>(ORDER.map((id) => [id, 1]));
  private readonly gOpacity = new Map<AgentId, number>(ORDER.map((id) => [id, 0.14]));
  private readonly pulses: Pulse[] = [];
  private focus: { from: AgentId; to: AgentId } | null = null;
  private focusE = 0;
  private nextFocusPulse = 0;
  private readonly ripples: Ripple[] = [];
  private readonly textures: Texture[] = [];
  private readonly glowTex: CanvasTexture;
  private readonly ringTex: CanvasTexture;
  private readonly bounds: Mesh;
  private readonly faces: GlassShell;
  private readonly shadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly particle: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly particleGlow: Sprite;
  private readonly envTexture: Texture;
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2(10, 10);
  private readonly tmp = new Vector3();

  private width = 1;
  private height = 1;
  private raf = 0;
  private lastTime = 0;
  private startTime = 0;
  private elapsed = 0;
  private active = true;
  private disposed = false;

  private pose: TetraPose = { x: 0, y: 0, scale: 1, visible: true };
  private target: TetraPose = this.pose;
  private autoRotate: boolean;
  private spinVel = IDLE_SPEED;
  private introDone: boolean;
  private hovered: AgentId | null = null;
  private highlighted: AgentId | null = null;

  private tilt = new Vector2();
  private tiltTarget = new Vector2();
  private dragging = false;
  private dragVel = 0;
  private dragVelX = 0;
  /** Инерция вращения «через верх» после отпускания. */
  private flipVel = 0;
  private dragTiltX = 0;
  private lastDragT = 0;
  private nextDispatch = 0;

  private flowState: {
    points: Vector3[];
    ids: (AgentId | null)[];
    segMs: number;
    t0: number;
    seg: number;
    resolve: (ok: boolean) => void;
  } | null = null;

  /** Вызывается после каждого кадра — для HTML-подписей. */
  onFrame: ((v: Record<AgentId, ProjectedVertex>, visible: boolean) => void) | null = null;
  onHover: ((id: AgentId | null) => void) | null = null;
  /** 0..1 — насколько камера внутри тетраэдра (каждый кадр, пока меняется). */
  onInside: ((e: number) => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly opts: TetraSceneOptions,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !opts.mobile,
      powerPreference: opts.mobile ? 'low-power' : 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.mobile ? 1.5 : 2));
    this.renderer.setClearColor(0x000000, 0);

    this.autoRotate = !opts.reducedMotion;
    this.introDone = !opts.playIntro || opts.reducedMotion;

    this.camera.position.set(0, 0, CAMERA_Z);
    this.scene.add(this.poseGroup);
    this.poseGroup.add(this.tiltGroup);
    this.tiltGroup.add(this.spinGroup);
    this.tiltGroup.rotation.x = 0.2; // немного сверху

    this.glowTex = glowTexture();
    this.ringTex = ringTexture();
    this.textures.push(this.glowTex, this.ringTex);

    // Окружение для бликов на шарах — именно оно даёт ощущение объёма.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTexture;

    const light = new Color(opts.colors.light);
    const glow = new Color(opts.colors.glow);
    this.edgeColor = new Color(opts.colors.edge);
    this.scene.add(new HemisphereLight(light, this.edgeColor, 0.5));
    const key = new DirectionalLight(light, 1.3);
    key.position.set(3, 5, 6);
    const rim = new DirectionalLight(glow, 1.1);
    rim.position.set(-4, 2, -5);
    this.scene.add(key, rim);

    for (const id of ORDER) {
      const c = new Color(opts.colors.vertices[id]);
      // Светлые вершины (Analyst) на светлом фоне не видны — для свечения берём цвет акцента.
      this.accent.set(id, luminance(c) > 0.7 ? glow.clone() : c);
    }

    this.buildVertices();
    this.buildEdges();
    this.faces = this.buildFaces();
    this.shadow = this.buildShadow();
    // Атмосфера — дюны внизу экрана (цвета — токены песка, розового, ink, фона).
    const vc = opts.colors.vertices;
    this.dunes = new SandDunes({
      mobile: opts.mobile,
      reducedMotion: opts.reducedMotion,
      pixelRatio: this.renderer.getPixelRatio(),
      bg: new Color(opts.colors.bg),
      sand: new Color(vc.analyst),
      rose: new Color(vc.orchestrator),
      ink: this.edgeColor.clone(),
      light: new Color(opts.colors.light),
    });
    if (opts.atmosphere) this.scene.add(...this.dunes.objects);

    this.core = new TetraCore(
      {
        agents: [vc.orchestrator, vc.data_engineer, vc.ml_engineer, vc.analyst].map((c) => new Color(c)) as [
          Color,
          Color,
          Color,
          Color,
        ],
        light: new Color(opts.colors.light),
      },
      this.renderer.getPixelRatio(),
      opts.mobile,
    );
    this.tiltGroup.add(this.core.group);

    this.bounds = new Mesh(new SphereGeometry(CIRCUMRADIUS * 1.05, 16, 12), new MeshBasicMaterial({ visible: false }));
    this.tiltGroup.add(this.bounds);

    this.particle = new Mesh(
      new SphereGeometry(0.09, opts.mobile ? 12 : 20, opts.mobile ? 8 : 14),
      new MeshBasicMaterial({ color: glow.clone(), transparent: true, opacity: 0 }),
    );
    this.particleGlow = this.makeSprite(glow, 0.7, 0);
    this.particle.add(this.particleGlow);
    this.spinGroup.add(this.particle);
    this.particle.visible = false;

    if (!opts.reducedMotion) {
      const n = opts.mobile ? 4 : 8;
      for (let i = 0; i < n; i++) this.spawnAmbient(Math.random());
    }
  }

  // ---------- Публичный API ----------

  start(): void {
    this.startTime = performance.now();
    this.lastTime = this.startTime;
    this.nextDispatch = this.startTime + INTRO_MS + 1200;
    if (!this.introDone) {
      this.spinGroup.rotation.y = -Math.PI * 2;
      ORDER.forEach((id) => this.appear.set(id, 0));
    }
    this.loop(this.startTime);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  /** Новая целевая поза; переход плавный. immediate — без анимации (первый показ). */
  setPose(pose: TetraPose, immediate = false): void {
    // Смена позы — маленький «толчок» вращения, чтобы переход ощущался живым.
    if (!immediate && pose !== this.target && this.introDone && this.autoRotate) this.kick(0.9);
    this.target = pose;
    if (immediate) this.pose = { ...pose };
    this.wake();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.wake();
  }

  /**
   * Передача текущей задачи: фоновые импульсы гаснут, по ребру from → to
   * идут крупные заметные импульсы. null — обычный фон.
   */
  setFocus(focus: { from: AgentId; to: AgentId } | null): void {
    const same = focus && this.focus && focus.from === this.focus.from && focus.to === this.focus.to;
    if (same || (!focus && !this.focus)) return;
    const was = this.focus;
    this.focus = focus;
    if (focus) {
      this.nextFocusPulse = 0;
    } else if (was && !this.opts.reducedMotion) {
      // вернуть фоновые импульсы, погасшие за время фокуса
      const missing = this.pulses.filter((p) => p.ambient && !p.sprite.visible).length;
      for (let i = 0; i < missing; i++) this.spawnAmbient(Math.random() * 0.5);
    }
    this.wake();
  }

  setHighlight(id: AgentId | null): void {
    if (id && id !== this.highlighted) this.flash.set(id, 1);
    this.highlighted = id;
    this.wake();
  }

  /** Заморозить вращение и плавно вернуть тетраэдр «лицом» — для анимации потока. */
  setAutoRotate(on: boolean): void {
    this.autoRotate = on && !this.opts.reducedMotion;
    this.wake();
  }

  /** Указатель в координатах окна (canvas сам не ловит события — он под контентом). */
  setPointer(clientX: number, clientY: number, rect: DOMRect): void {
    if (this.opts.mobile) return;
    this.toNdc(clientX, clientY, rect, this.pointer);
    // Наклон считаем от всего окна — тетраэдр «следит» за курсором где угодно.
    this.tiltTarget.set((clientX / window.innerWidth) * 2 - 1, -((clientY / window.innerHeight) * 2 - 1));
  }

  clearPointer(): void {
    this.pointer.set(10, 10);
    this.tiltTarget.set(0, 0);
  }

  /** Что под указателем — для курсора, drag и клика. */
  /** force — проверять и на телефоне (для двойного тапа). */
  hitTest(clientX: number, clientY: number, rect: DOMRect, force = false): TetraHit {
    if ((this.opts.mobile && !force) || this.pose.scale < 0.05 || !this.target.visible) return null;
    const ndc = this.toNdc(clientX, clientY, rect, new Vector2());
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects([...this.spheres.values()], false)[0];
    if (hit) return { kind: 'vertex', id: hit.object.userData['id'] as AgentId };
    return this.raycaster.intersectObject(this.bounds, false).length ? { kind: 'body' } : null;
  }

  beginDrag(): void {
    this.dragging = true;
    this.dragVel = 0;
    this.dragVelX = 0;
    this.flipVel = 0;
    this.lastDragT = performance.now();
    this.wake();
  }

  /** Сдвиг указателя в px с прошлого события. */
  dragBy(dx: number, dy: number): void {
    if (!this.dragging) return;
    const now = performance.now();
    const rot = dx * 0.009;
    this.spinGroup.rotation.y += rot;
    const dt = Math.max(0.008, (now - this.lastDragT) / 1000);
    this.dragVel = damp(this.dragVel, rot / dt, 18, dt);
    this.lastDragT = now;
    // Вверх-вниз — тоже без ограничений: можно перевернуть на 360°.
    const rotX = dy * 0.009;
    this.dragTiltX += rotX;
    this.dragVelX = damp(this.dragVelX, rotX / dt, 18, dt);
  }

  endDrag(): void {
    if (!this.dragging) return;
    this.dragging = false;
    // Отпустили — крутится по инерции и плавно возвращается к медленному вращению.
    const idle = performance.now() - this.lastDragT > 120;
    this.spinVel = idle ? IDLE_SPEED : clamp(this.dragVel, -MAX_SPIN, MAX_SPIN);
    this.flipVel = idle ? 0 : clamp(this.dragVelX, -MAX_SPIN, MAX_SPIN);
    this.dunes.puff(Math.min(0.7, (Math.abs(this.spinVel) + Math.abs(this.flipVel)) * 0.12));
  }

  /** Клик по шару: волна, вспышка и импульсы от агента ко всем остальным. */
  poke(id: AgentId): void {
    this.flash.set(id, 1);
    this.spawnRipple(id, 1.5);
    if (!this.opts.reducedMotion) {
      for (const other of ORDER) {
        if (other === id) continue;
        this.spawnPulse(this.positions[id], this.positions[other], 1.6, 0.36, false, other, this.accent.get(id)!);
      }
      this.kick(0.8);
      this.dunes.puff(0.6);
    }
    this.wake();
  }

  /** Влететь внутрь тетраэдра (двойной клик). */
  enter(): void {
    if (!this.introDone || this.pose.scale < 0.05) return;
    this.insideWant = true;
    this.zoom = 1;
    this.zoomWant = 1;
    this.core.reset();
    ORDER.forEach((id) => this.flash.set(id, 0.8));
    this.dunes.puff(0.5);
    this.wake();
  }

  /** Внутри: вращение атома указателем. */
  atomDragStart(): void {
    this.core.beginDrag();
    this.wake();
  }

  atomDragBy(dx: number, dy: number): void {
    const now = performance.now();
    const dt = this.lastAtomDrag ? (now - this.lastAtomDrag) / 1000 : 1 / 60;
    this.lastAtomDrag = now;
    this.core.dragBy(dx, dy, dt);
    this.wake();
  }

  atomDragEnd(): void {
    this.lastAtomDrag = 0;
    this.core.endDrag();
  }

  /** Внутри: клик — импульс и смена формы атома. */
  atomPulse(): void {
    this.core.pulse();
    this.wake();
  }

  /** Внутри: толчок вращения (стрелки). */
  atomSpin(x: number, y: number): void {
    this.core.spin(x, y);
    this.wake();
  }

  /** Внутри: колесо приближает / отдаляет атом. */
  atomZoom(deltaY: number): void {
    this.zoomWant = clamp(this.zoomWant * Math.exp(deltaY * 0.0008), 0.7, 1.8);
    this.wake();
  }

  /** Вылететь обратно (Esc, пробел, двойной клик, кнопка). */
  exit(): void {
    if (!this.insideWant) return;
    this.insideWant = false;
    this.wake();
  }

  get inside(): boolean {
    return this.insideWant;
  }

  /** Видимость дюн 0..1 — полностью на главном экране. */
  setDunes(v: number): void {
    this.dunes.setDunes(this.opts.reducedMotion ? v * 0.8 : v);
    this.wake();
  }

  /** Прокрутка страницы подкручивает тетраэдр. */
  nudge(scrollDelta: number): void {
    if (!this.introDone || this.dragging || !this.autoRotate) return;
    this.kick(clamp(scrollDelta * 0.004, -1.2, 1.2));
    this.dunes.puff(Math.min(0.5, Math.abs(scrollDelta) * 0.002));
  }

  /**
   * Частица летит по точкам (вершины или «вход»/«выход»), segMs на каждый отрезок.
   * done резолвится true по завершении или false при отмене.
   */
  flow(path: FlowPoint[], segMs = 900): FlowHandle {
    this.cancelFlow();
    let resolve!: (ok: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    const points = path.map((p) => this.flowPoint(p));
    const ids = path.map((p) => (p === 'in' || p === 'out' ? null : p));
    const target = path.find((p) => p !== 'in' && p !== 'out' && p !== 'orchestrator') as AgentId | undefined;
    const color = target ? this.accent.get(target)! : new Color(this.opts.colors.glow);
    this.particle.material.color.copy(color);
    this.particleGlow.material.color.copy(color);
    this.flowState = { points, ids, segMs: this.opts.reducedMotion ? 1 : segMs, t0: performance.now(), seg: -1, resolve };
    this.particle.visible = true;
    this.wake();
    return { done, cancel: () => this.cancelFlow() };
  }

  cancelFlow(): void {
    if (!this.flowState) return;
    const { resolve } = this.flowState;
    this.flowState = null;
    this.particle.visible = false;
    this.particle.material.opacity = 0;
    resolve(false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.cancelFlow();
    this.onFrame = null;
    this.onHover = null;
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    this.scene.traverse((o: Object3D) => {
      const m = o as Mesh;
      if ((m as unknown as Sprite).isSprite) {
        materials.add(m.material as Material); // геометрия спрайтов общая для three.js — не трогаем
      } else if (m.geometry) {
        geometries.add(m.geometry);
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x && materials.add(x));
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.envTexture.dispose();
    this.scene.environment = null;
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---------- Построение ----------

  private makeSprite(color: Color, size: number, opacity: number, tex: Texture = this.glowTex): Sprite {
    const s = new Sprite(
      new SpriteMaterial({ map: tex, color: color.clone(), transparent: true, opacity, depthWrite: false }),
    );
    s.scale.setScalar(size);
    return s;
  }

  private buildVertices(): void {
    const seg = this.opts.mobile ? 24 : 48;
    const sphereGeo = new SphereGeometry(SPHERE_R, seg, Math.round(seg * 0.75));
    for (const id of ORDER) {
      const color = new Color(this.opts.colors.vertices[id]);
      const mat = new MeshPhysicalMaterial({
        color,
        roughness: 0.5,
        metalness: 0,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
        envMapIntensity: 0.4,
        emissive: color,
        emissiveIntensity: 0.3,
      });
      const sphere = new Mesh(sphereGeo, mat);
      sphere.position.copy(this.positions[id]);
      sphere.userData['id'] = id;
      this.spinGroup.add(sphere);
      this.spheres.set(id, sphere);

      const glow = this.makeSprite(this.accent.get(id)!, SPHERE_R * 4, 0.14);
      glow.position.copy(sphere.position);
      glow.renderOrder = -1;
      this.spinGroup.add(glow);
      this.glows.set(id, glow);
    }
  }

  /** Рёбра — тонкие тёмные линии. */
  private buildEdges(): void {
    const up = new Vector3(0, 1, 0);
    for (let i = 0; i < ORDER.length; i++) {
      for (let j = i + 1; j < ORDER.length; j++) {
        const geo = new CylinderGeometry(EDGE_R, EDGE_R, 1, this.opts.mobile ? 6 : 10, 1);
        const a = this.positions[ORDER[i]];
        const b = this.positions[ORDER[j]];
        const dir = new Vector3().subVectors(b, a);
        const mesh = new Mesh(geo, new MeshBasicMaterial({ color: this.edgeColor.clone(), transparent: true, opacity: 0.9 }));
        mesh.scale.set(1, dir.length(), 1);
        mesh.position.copy(a).addScaledVector(dir, 0.5);
        mesh.quaternion.setFromUnitVectors(up, dir.normalize());
        this.spinGroup.add(mesh);
        this.edges.push({ mesh, a: ORDER[i], b: ORDER[j] });
      }
    }
  }

  /** Стеклянная оболочка — тетраэдр читается как стеклянная колба с песком. */
  private buildFaces(): GlassShell {
    const shell = new GlassShell(
      ORDER.map((id) => this.positions[id]),
      new Color(this.opts.colors.glass),
      new Color(this.opts.colors.light),
      this.opts.reducedMotion,
    );
    this.spinGroup.add(shell.mesh);
    return shell;
  }

  /** Мягкая тень под тетраэдром — «висит» в пространстве. */
  private buildShadow(): Mesh<PlaneGeometry, MeshBasicMaterial> {
    const mesh = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: this.glowTex, color: this.edgeColor.clone(), transparent: true, opacity: 0.2, depthWrite: false }),
    );
    mesh.scale.set(3.6, 0.6, 1);
    mesh.position.set(0, -CIRCUMRADIUS * 0.98, -0.6);
    mesh.renderOrder = -3;
    this.poseGroup.add(mesh);
    return mesh;
  }

  private flowPoint(p: FlowPoint): Vector3 {
    if (p === 'in') return this.positions.orchestrator.clone().add(new Vector3(-1.6, 1.3, 0.4));
    if (p === 'out') return new Vector3(3.2, -0.2, 0.6);
    return this.positions[p].clone();
  }

  // ---------- Импульсы и волны ----------

  private spawnPulse(
    from: Vector3,
    to: Vector3,
    speed: number,
    size: number,
    ambient: boolean,
    arriveAt: AgentId | null,
    color: Color,
    t = 0,
  ): void {
    let p = this.pulses.find((x) => !x.sprite.visible && x.ambient === ambient);
    if (!p) {
      const sprite = this.makeSprite(color, size, 0);
      this.spinGroup.add(sprite);
      p = { sprite, from: new Vector3(), to: new Vector3(), t: 0, speed, size, ambient, arriveAt };
      this.pulses.push(p);
    }
    p.from.copy(from);
    p.to.copy(to);
    p.t = t;
    p.speed = speed;
    p.size = size;
    p.arriveAt = arriveAt;
    p.sprite.material.color.copy(color);
    p.sprite.visible = true;
  }

  /** Фоновый импульс по случайному ребру — «команда переговаривается». */
  private spawnAmbient(t = 0): void {
    const e = this.edges[Math.floor(Math.random() * this.edges.length)];
    const forward = Math.random() > 0.5;
    const a = forward ? e.a : e.b;
    const b = forward ? e.b : e.a;
    this.spawnPulse(this.positions[a], this.positions[b], 0.35 + Math.random() * 0.35, 0.3, true, null, this.accent.get(a)!, t);
  }

  private spawnRipple(id: AgentId, size: number): void {
    let r = this.ripples.find((x) => !x.sprite.visible);
    if (!r) {
      const sprite = this.makeSprite(this.accent.get(id)!, 0.1, 0, this.ringTex);
      this.spinGroup.add(sprite);
      r = { sprite, t: 0, size };
      this.ripples.push(r);
    }
    r.t = 0;
    r.size = size;
    r.sprite.position.copy(this.positions[id]);
    r.sprite.material.color.copy(this.accent.get(id)!);
    r.sprite.visible = true;
  }

  /** Orchestrator раз в несколько секунд «отдаёт задачу» случайному агенту. */
  private dispatch(now: number): void {
    if (this.opts.reducedMotion || this.flowState || this.focus || this.dragging || !this.autoRotate) return;
    if (now < this.nextDispatch) return;
    this.nextDispatch = now + 3200 + Math.random() * 2600;
    const to = EXECUTORS[Math.floor(Math.random() * EXECUTORS.length)];
    this.flash.set('orchestrator', 0.6);
    this.spawnPulse(this.positions.orchestrator, this.positions[to], 1.1, 0.7, false, to, this.accent.get(to)!);
  }

  /** Импульсы текущей задачи по ребру фокуса. */
  private updateFocus(now: number, dt: number): void {
    this.focusE = damp(this.focusE, this.focus ? 1 : 0, 3, dt);
    const f = this.focus;
    if (!f || this.flowState || now < this.nextFocusPulse) return;
    this.nextFocusPulse = now + (this.opts.reducedMotion ? 2400 : 1250);
    this.flash.set(f.from, Math.max(this.flash.get(f.from)!, 0.8));
    this.spawnRipple(f.from, 0.8);
    this.spawnPulse(this.positions[f.from], this.positions[f.to], 0.75, 0.95, false, f.to, this.accent.get(f.to)!);
  }

  private kick(v: number): void {
    this.spinVel = clamp(this.spinVel + v, -MAX_SPIN, MAX_SPIN);
    this.wake();
  }

  // ---------- Цикл ----------

  private wake(): void {
    if (!this.raf && !this.disposed) {
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame((t) => this.loop(t));
    }
  }

  private loop = (now: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    this.updatePose(dt);
    this.updateIntro(now);
    this.updateSpin(dt);
    this.updateTilt(dt);
    this.updateInside(dt);
    this.updateHover();
    this.dispatch(now);
    this.updateFocus(now, dt);
    this.updatePulses(dt);
    this.updateRipples(dt);
    this.updateHighlights(dt);
    this.updateFlow(now);

    const visible = this.pose.scale > 0.01;
    if (visible) this.renderer.render(this.scene, this.camera);
    else this.renderer.clear();
    this.onFrame?.(this.project(), visible);

    const settled = !this.target.visible && !visible;
    if (this.active && !settled) {
      this.raf = requestAnimationFrame(this.loop);
    }
  };

  private updatePose(dt: number): void {
    const p = this.pose;
    const t = this.target;
    p.x = damp(p.x, t.x, POSE_LAMBDA, dt);
    p.y = damp(p.y, t.y, POSE_LAMBDA, dt);
    p.scale = damp(p.scale, t.scale, POSE_LAMBDA, dt);
    const halfH = Math.tan((FOV * Math.PI) / 360) * CAMERA_Z;
    const halfW = halfH * this.camera.aspect;
    this.poseGroup.position.set(p.x * halfW, p.y * halfH, 0);
    // На узких экранах уменьшаем, чтобы тетраэдр не обрезался.
    const fit = Math.min(1, this.camera.aspect / 1.1);
    this.poseGroup.scale.setScalar(Math.max(0.0001, p.scale * (this.opts.mobile ? 1 : fit)));
  }

  private updateIntro(now: number): void {
    if (this.introDone) return;
    const k = Math.min(1, (now - this.startTime) / INTRO_MS);
    this.spinGroup.rotation.y = -Math.PI * 2 * (1 - easeInOutCubic(k));
    // Шары «выпрыгивают» по очереди, рёбра и грани проявляются.
    ORDER.forEach((id, i) => this.appear.set(id, easeOutBack(clamp((k - i * 0.1) / 0.45, 0, 1))));
    const fade = clamp((k - 0.2) / 0.5, 0, 1);
    this.edges.forEach((e) => (e.mesh.material.opacity = 0.9 * fade));
    this.dunes.setOpacity(clamp(k * 1.5, 0, 1));
    this.faces.opacity = fade;
    if (k >= 1) {
      this.introDone = true;
      this.spinGroup.rotation.y = 0;
      this.spinVel = IDLE_SPEED + 1.2; // после интро — инерция переходит в медленное вращение
      ORDER.forEach((id) => this.appear.set(id, 1));
    }
  }

  private updateSpin(dt: number): void {
    if (!this.introDone || this.dragging) return;
    if (this.autoRotate) {
      const wanted = this.hovered ? IDLE_SPEED * 0.25 : IDLE_SPEED * (1 + this.dunes.gust * 1.6);
      this.spinVel = damp(this.spinVel, wanted, 1.4, dt);
      this.spinGroup.rotation.y += this.spinVel * dt;
    } else {
      // Плавно возвращаемся к ближайшему «фронтальному» углу.
      this.spinVel = 0;
      const full = Math.PI * 2;
      const r = this.spinGroup.rotation.y;
      const nearest = Math.round(r / full) * full;
      this.spinGroup.rotation.y = damp(r, nearest, 3, dt);
    }
  }

  private updateTilt(dt: number): void {
    const still = this.opts.reducedMotion;
    this.tilt.x = damp(this.tilt.x, this.tiltTarget.x, 3, dt);
    this.tilt.y = damp(this.tilt.y, this.tiltTarget.y, 3, dt);
    if (!this.dragging) {
      // Докручивается по инерции, затем встаёт ровно — к ближайшему полному обороту.
      this.dragTiltX += this.flipVel * dt;
      this.flipVel = damp(this.flipVel, 0, 1.6, dt);
      if (Math.abs(this.flipVel) < 0.6) {
        const full = Math.PI * 2;
        this.dragTiltX = damp(this.dragTiltX, Math.round(this.dragTiltX / full) * full, 2, dt);
      }
    }

    const t = this.elapsed;
    const bob = still ? 0 : Math.sin(t * 1.1) * 0.07;
    // Внутри тетраэдра наклоны гасим — атом строго по центру.
    const out = 1 - this.insideE;
    this.tiltGroup.rotation.x = (0.2 - this.tilt.y * 0.22 + this.dragTiltX) * out;
    const gust = this.dunes.gust;
    this.tiltGroup.rotation.z = (-this.tilt.x * 0.1 + (still ? 0 : Math.sin(t * 0.6) * 0.025) - gust * 0.08) * out;
    this.tiltGroup.position.set((this.tilt.x * 0.12 + gust * 0.08) * out, (bob + this.tilt.y * 0.08) * out, 0);

    // Тень «дышит» вместе с покачиванием: выше — меньше и светлее.
    const lift = bob / 0.07;
    this.shadow.scale.set(3.6 - lift * 0.25, 0.6 - lift * 0.04, 1);
    this.shadow.material.opacity = 0.2 - lift * 0.04;
    this.shadow.position.x = this.tilt.x * 0.05;

    // Ветер: песок обтекает тетраэдр, а порывы качают и подкручивают его.
    // Дюны: курсор — как ветер, под тетраэдром песок приподнимается.
    this.poseGroup.getWorldPosition(this.tmp).project(this.camera);
    this.tetraNdc.set(this.tmp.x, this.tmp.y);
    this.dunes.update(dt, this.camera.aspect, this.pointer, this.tetraNdc);
    this.faces.update(dt, this.poseGroup.scale.x);
  }

  /** Полёт камеры внутрь тетраэдра и обратно. */
  private updateInside(dt: number): void {
    const want = this.insideWant ? 1 : 0;
    const speed = this.opts.reducedMotion ? 10 : 1 / 1.7;
    if (this.insideP !== want) {
      const step = dt * speed;
      this.insideP = want > this.insideP ? Math.min(want, this.insideP + step) : Math.max(want, this.insideP - step);
    }
    const e = easeInOutCubic(this.insideP);
    this.insideE = e;
    const fl = Math.max(...ORDER.map((id) => this.flash.get(id)!));
    this.core.update(dt, clamp((e - 0.45) / 0.55, 0, 1), fl, this.opts.reducedMotion, this.pointer);
    this.zoom = damp(this.zoom, this.zoomWant, 5, dt);
    if (e === 0 && this.lastInsideE === 0) return;

    // Камера летит в центр тетраэдра сквозь переднюю грань и смотрит на ядро.
    this.poseGroup.getWorldPosition(this.insideCenter);
    const s = this.poseGroup.scale.x;
    this.core.group.getWorldPosition(this.insideCenter);
    this.camWant.set(this.insideCenter.x, this.insideCenter.y, this.insideCenter.z + 0.42 * s * this.zoom);
    this.camera.position.set(0, 0, CAMERA_Z).lerp(this.camWant, e);
    this.lookTarget.set(0, 0, 0).lerp(this.insideCenter, e);
    this.camera.lookAt(this.lookTarget);
    this.camera.fov = FOV + (72 - FOV) * e;
    this.camera.updateProjectionMatrix();

    this.dunes.setMute(1 - e);
    this.shadow.material.opacity *= 1 - e;
    if (e !== this.lastInsideE) {
      this.lastInsideE = e;
      this.onInside?.(e);
    }
  }

  private updateHover(): void {
    if (this.opts.mobile || this.pose.scale < 0.05) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects([...this.spheres.values()], false)[0];
    const id = (hit?.object.userData['id'] as AgentId | undefined) ?? null;
    if (id !== this.hovered) {
      this.hovered = id;
      if (id) this.flash.set(id, Math.max(this.flash.get(id)!, 0.5));
      this.onHover?.(id);
    }
  }

  private updatePulses(dt: number): void {
    for (const p of this.pulses) {
      if (!p.sprite.visible) continue;
      p.t += dt * p.speed;
      if (p.t >= 1) {
        p.sprite.visible = false;
        if (p.arriveAt) {
          this.flash.set(p.arriveAt, 1);
          this.spawnRipple(p.arriveAt, 1.2);
        }
        if (p.ambient && !this.focus && !this.opts.reducedMotion) this.spawnAmbient();
        continue;
      }
      const k = easeInOutCubic(p.t);
      p.sprite.position.lerpVectors(p.from, p.to, k);
      const fade = Math.sin(Math.PI * p.t);
      p.sprite.material.opacity = (p.ambient ? 0.75 * (1 - this.focusE) : 1) * fade * (1 - this.insideE);
      p.sprite.scale.setScalar(p.size * (0.6 + 0.4 * fade));
    }
  }

  private updateRipples(dt: number): void {
    for (const r of this.ripples) {
      if (!r.sprite.visible) continue;
      r.t += dt * 1.4;
      if (r.t >= 1) {
        r.sprite.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - r.t, 3);
      r.sprite.scale.setScalar(SPHERE_R * 2 + e * r.size);
      r.sprite.material.opacity = 0.8 * (1 - r.t) * (1 - this.insideE);
    }
  }

  private updateHighlights(dt: number): void {
    const t = this.elapsed;
    const breathe = this.opts.reducedMotion ? 0 : 1;
    const focus = this.hovered ?? this.highlighted;
    ORDER.forEach((id, i) => {
      const on = id === this.hovered || id === this.highlighted;
      const f = damp(this.flash.get(id)!, 0, 2.2, dt);
      this.flash.set(id, f);
      const sphere = this.spheres.get(id)!;
      const glow = this.glows.get(id)!;
      const base = this.appear.get(id)!;
      const target = (on ? 1.28 : 1) * (1 + 0.035 * breathe * Math.sin(t * 1.7 + i * 1.3)) * (1 + f * 0.22);
      const s = damp(this.sScale.get(id)!, target, 9, dt);
      this.sScale.set(id, s);
      // Внутри шары и рёбра растворяются — остаются стеклянные стены и атом.
      const hide = 1 - this.insideE;
      sphere.scale.setScalar(Math.max(0.001, s * base * hide));
      sphere.material.emissiveIntensity = damp(sphere.material.emissiveIntensity, on ? 0.45 : 0.3 + f * 0.3, 8, dt);
      // Остальные чуть отступают на задний план, когда один в фокусе.
      const dim = focus && !on ? 0.06 : 0.14;
      const g = damp(this.gOpacity.get(id)!, (on ? 0.45 : dim) + f * 0.3, 8, dt);
      this.gOpacity.set(id, g);
      glow.material.opacity = g * Math.min(1, base) * hide;
      glow.scale.setScalar(SPHERE_R * (4 + f * 2 + (on ? 1 : 0)) * Math.max(0.001, base));
    });

    // Рёбра вершины в фокусе загораются её цветом и становятся толще.
    for (const e of this.edges) {
      const lit = focus && (e.a === focus || e.b === focus);
      const fl = Math.max(this.flash.get(e.a)!, this.flash.get(e.b)!) * 0.6;
      const w = damp(e.mesh.scale.x, lit ? 2 : 1 + fl, 8, dt);
      e.mesh.scale.x = e.mesh.scale.z = w;
      if (this.introDone) e.mesh.material.opacity = (focus && !lit ? 0.4 : 0.9) * (1 - this.insideE * 0.97);
    }
    if (this.introDone) this.faces.opacity = damp(this.faces.opacity, focus ? 1.3 : 1, 4, dt);
  }

  private updateFlow(now: number): void {
    const f = this.flowState;
    if (!f) return;
    const segs = f.points.length - 1;
    const total = f.segMs * segs;
    const k = Math.min(1, (now - f.t0) / total);
    const pos = k * segs;
    const i = Math.min(segs - 1, Math.floor(pos));
    if (i !== f.seg) {
      // Пришли в вершину — волна и вспышка.
      const id = f.ids[i];
      if (id && f.seg !== -1) {
        this.flash.set(id, 1);
        this.spawnRipple(id, 1.4);
      }
      f.seg = i;
    }
    const local = easeInOutCubic(pos - i);
    this.particle.position.lerpVectors(f.points[i], f.points[i + 1], local);
    const op = Math.min(1, k * 8, (1 - k) * 8 + 0.15);
    this.particle.material.opacity = op;
    this.particleGlow.material.opacity = op * 0.8;
    if (k >= 1) {
      const last = f.ids[f.ids.length - 1];
      if (last) {
        this.flash.set(last, 1);
        this.spawnRipple(last, 1.4);
      }
      this.flowState = null;
      this.particle.visible = false;
      f.resolve(true);
    }
  }

  private toNdc(clientX: number, clientY: number, rect: DOMRect, out: Vector2): Vector2 {
    return out.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  }

  private project(): Record<AgentId, ProjectedVertex> {
    const out = {} as Record<AgentId, ProjectedVertex>;
    const halfH = Math.tan((FOV * Math.PI) / 360) * CAMERA_Z;
    const pxPerUnit = this.height / 2 / halfH;
    const scale = this.poseGroup.scale.x;
    for (const id of ORDER) {
      const sphere = this.spheres.get(id)!;
      sphere.getWorldPosition(this.tmp);
      const z = this.tmp.z;
      this.tmp.project(this.camera);
      const persp = CAMERA_Z / (CAMERA_Z - z);
      out[id] = {
        x: ((this.tmp.x + 1) / 2) * this.width,
        y: ((1 - this.tmp.y) / 2) * this.height,
        r: SPHERE_R * sphere.scale.x * scale * persp * pxPerUnit,
        depth: (this.tmp.z + 1) / 2,
      };
    }
    return out;
  }
}

function luminance(c: Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
