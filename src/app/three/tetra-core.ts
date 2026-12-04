import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineLoop,
  Mesh,
  MeshPhysicalMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';

export interface TetraCoreColors {
  /** Цвета агентов: Orchestrator, Data Engineer, ML Engineer, Analyst. */
  agents: [Color, Color, Color, Color];
  light: Color;
}

/*
 * Внутри тетраэдра — атом «единого интеллекта»:
 *  — ядро из частиц цветов всех четырёх агентов, медленно «дышит»;
 *  — три классические орбиты (под 60°), по ним бегут электроны-агенты
 *    со светящимся хвостом;
 *  — мягкое электронное облако вокруг.
 * Интерактив: перетаскивание вращает атом с инерцией, клик — импульс и смена формы,
 * курсор слегка поворачивает атом к себе и «разогревает» ядро.
 * Размеры — в координатах тетраэдра (радиус описанной сферы ≈ 1.45).
 */
const ORBIT_A = 0.21;

/** Формы атома: повороты трёх орбит (x, y, z) и сплюснутость эллипса (b / a). */
interface AtomForm {
  rot: [number, number, number][];
  flat: number;
}
const T = Math.PI / 3;
/*
 * Порядок Эйлера XYZ: сначала Ry разворачивает плоскость орбиты вокруг вертикали,
 * затем Rx наклоняет её. Разные Ry → у орбит разные нормали, атом объёмный с любого ракурса.
 */
const FORMS: AtomForm[] = [
  // классический атом — три вытянутых эллипса в разных плоскостях
  { rot: [[0.55, 0, 0], [0.55, 2 * T, 0.5], [0.55, 4 * T, -0.5]], flat: 0.42 },
  // гироскоп — три почти круглые взаимно перпендикулярные орбиты, наклонённые к зрителю
  { rot: [[0.6, 0.6, 0], [0.6 + Math.PI / 2, 0.6, 0], [0.6, 0.6 + Math.PI / 2, 0]], flat: 0.94 },
  // веер — орбиты расходятся вокруг наклонной оси, как лепестки
  { rot: [[1.0, 0.35, 0], [1.0, 0.35 + 2 * T, 0], [1.0, 0.35 + 4 * T, 0]], flat: 0.3 },
];

const TRAIL_VERTEX = /* glsl */ `
  uniform float uHead;
  uniform float uPixelRatio;
  uniform float uShow;
  uniform float uDot;
  attribute float aAng;
  varying float vTrail;
  varying float vNear;
  void main() {
    float d = fract(uHead - aAng);          // 0 у электрона, растёт к хвосту
    vTrail = exp(-d * 9.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // Глубина относительно центра атома: дальняя половина орбиты тусклее — читается объём.
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float radius = length(modelViewMatrix[0].xyz) * ${ORBIT_A.toFixed(3)};
    vNear = smoothstep(-radius, radius, mv.z - center.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uDot * uPixelRatio * (0.4 + 1.6 * vTrail) * (0.7 + 0.6 * vNear) / -mv.z;
  }
`;

const TRAIL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uShow;
  uniform float uBase;
  varying float vTrail;
  varying float vNear;
  void main() {
    float a = (uBase * (0.25 + 1.5 * vNear) + 0.85 * vTrail) * uShow * (0.55 + 0.45 * vNear);
    #ifdef IS_POINTS
      float r = length(gl_PointCoord - 0.5);
      if (r > 0.5) discard;
      a *= smoothstep(0.5, 0.0, r) * vTrail;
    #endif
    if (a < 0.005) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERTEX = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uTime;
  attribute vec3 aColor;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vTw = 0.5 + 0.5 * sin(uTime * 1.3 + aPhase * 6.2831);
    gl_PointSize = max(1.0, uPixelRatio * 0.9 / -mv.z);
    vColor = aColor;
  }
`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform float uShow;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vColor, smoothstep(0.5, 0.1, r) * (0.25 + 0.5 * vTw) * uShow);
    #include <colorspace_fragment>
  }
`;

interface Orbit {
  pivot: Group;
  /** Эллипс: окружность, сплющенная по y. */
  ring: Group;
  electron: Mesh<SphereGeometry, MeshPhysicalMaterial>;
  mats: ShaderMaterial[];
  speed: number;
  /** Положение электрона на орбите, 0..1. */
  head: number;
  rot: Vector3;
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export class TetraCore {
  readonly group = new Group();
  private readonly atom = new Group();
  private readonly nucleus = new Group();
  private readonly nucleons: { mesh: Mesh; home: [number, number, number]; phase: number }[] = [];
  private readonly orbits: Orbit[] = [];
  private readonly cloud: Points<BufferGeometry, ShaderMaterial>;
  private readonly mats: ShaderMaterial[] = [];
  private time = 0;

  // Интерактив
  private readonly userRot = new Vector2();
  private readonly rotVel = new Vector2();
  private dragging = false;
  private readonly lookCur = new Vector2();
  private excite = 0;
  private heat = 0;
  private form = 0;
  private flat = FORMS[0].flat;

  constructor(colors: TetraCoreColors, pixelRatio: number, mobile: boolean) {
    const seg = mobile ? 16 : 28;

    // Ядро: частицы на сфере Фибоначчи, цвета всех агентов вперемешку.
    const n = 16;
    const geo = new SphereGeometry(0.021, seg, Math.round(seg * 0.75));
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      const home: [number, number, number] = [Math.cos(a) * r * 0.03, y * 0.03, Math.sin(a) * r * 0.03];
      const c = colors.agents[i % 4];
      const mesh = new Mesh(
        geo,
        new MeshPhysicalMaterial({
          color: c.clone(),
          roughness: 0.35,
          clearcoat: 1,
          clearcoatRoughness: 0.2,
          envMapIntensity: 0.8,
          emissive: c.clone(),
          emissiveIntensity: 0.2,
        }),
      );
      mesh.position.set(...home);
      this.nucleus.add(mesh);
      this.nucleons.push({ mesh, home, phase: Math.random() * Math.PI * 2 });
    }
    this.atom.add(this.nucleus);

    // Три орбиты под 60°, электроны — три агента-исполнителя.
    const electrons = [colors.agents[1], colors.agents[2], colors.agents[3].clone().lerp(colors.agents[0], 0.6)];
    electrons.forEach((c, i) => {
      const pivot = new Group();
      const ring = new Group();
      const r0 = FORMS[0].rot[i];
      pivot.rotation.set(...r0);

      const pts = mobile ? 160 : 320;
      const pos: number[] = [];
      const ang: number[] = [];
      for (let k = 0; k < pts; k++) {
        const t = k / pts;
        pos.push(Math.cos(t * Math.PI * 2) * ORBIT_A, Math.sin(t * Math.PI * 2) * ORBIT_A, 0);
        ang.push(t);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      g.setAttribute('aAng', new Float32BufferAttribute(ang, 1));

      const uniforms = (base: number, dot: number) => ({
        uHead: { value: 0 },
        uColor: { value: c.clone() },
        uShow: { value: 0 },
        uBase: { value: base },
        uDot: { value: dot },
        uPixelRatio: { value: pixelRatio },
      });
      const lineMat = new ShaderMaterial({
        vertexShader: TRAIL_VERTEX,
        fragmentShader: TRAIL_FRAGMENT,
        uniforms: uniforms(0.3, 0),
        transparent: true,
        depthWrite: false,
      });
      const glowMat = new ShaderMaterial({
        vertexShader: TRAIL_VERTEX,
        fragmentShader: TRAIL_FRAGMENT,
        uniforms: uniforms(0, 5),
        defines: { IS_POINTS: '' },
        transparent: true,
        depthWrite: false,
      });
      const line = new LineLoop(g, lineMat);
      const glow = new Points(g, glowMat);

      const electron = new Mesh(
        new SphereGeometry(0.012, seg, Math.round(seg * 0.75)),
        new MeshPhysicalMaterial({
          color: c.clone().lerp(colors.light, 0.15),
          roughness: 0.2,
          clearcoat: 1,
          emissive: c.clone(),
          emissiveIntensity: 0.5,
        }),
      );
      ring.add(line, glow);
      pivot.add(ring, electron);
      this.atom.add(pivot);
      this.mats.push(lineMat, glowMat);
      this.orbits.push({
        pivot,
        ring,
        electron,
        mats: [lineMat, glowMat],
        speed: 0.32 + i * 0.07,
        head: i / 3,
        rot: new Vector3(...r0),
      });
    });

    // Электронное облако — мягкая дымка вокруг.
    const cn = mobile ? 400 : 1000;
    const cpos: number[] = [];
    const ccol: number[] = [];
    const cph: number[] = [];
    for (let i = 0; i < cn; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = 0.06 + Math.pow(Math.random(), 0.6) * 0.22;
      const s = Math.sqrt(1 - u * u);
      cpos.push(Math.cos(a) * s * r, u * r * 0.7, Math.sin(a) * s * r);
      const c = colors.agents[i % 4];
      ccol.push(c.r, c.g, c.b);
      cph.push(Math.random());
    }
    const cg = new BufferGeometry();
    cg.setAttribute('position', new Float32BufferAttribute(cpos, 3));
    cg.setAttribute('aColor', new Float32BufferAttribute(ccol, 3));
    cg.setAttribute('aPhase', new Float32BufferAttribute(cph, 1));
    const cloudMat = new ShaderMaterial({
      vertexShader: CLOUD_VERTEX,
      fragmentShader: CLOUD_FRAGMENT,
      uniforms: { uPixelRatio: { value: pixelRatio }, uTime: { value: 0 }, uShow: { value: 0 } },
      transparent: true,
      depthWrite: false,
    });
    this.cloud = new Points(cg, cloudMat);
    this.mats.push(cloudMat);

    this.group.add(this.cloud, this.atom);
    this.group.visible = false;
  }

  /** Начать вращение атома указателем. */
  beginDrag(): void {
    this.dragging = true;
    this.rotVel.set(0, 0);
  }

  /** Сдвиг указателя в пикселях → поворот; скорость копится для инерции. */
  dragBy(dx: number, dy: number, dt: number): void {
    const k = 0.0075;
    this.userRot.x += dy * k;
    this.userRot.y += dx * k;
    const step = Math.max(dt, 1 / 120);
    this.rotVel.set(damp(this.rotVel.x, (dy * k) / step, 14, step), damp(this.rotVel.y, (dx * k) / step, 14, step));
  }

  endDrag(): void {
    this.dragging = false;
  }

  /** Толчок вращения (стрелки на клавиатуре). */
  spin(x: number, y: number): void {
    this.rotVel.x += x;
    this.rotVel.y += y;
  }

  /** Клик: импульс по атому и плавный переход к следующей форме. */
  pulse(): void {
    this.excite = 1;
    this.form = (this.form + 1) % FORMS.length;
  }

  /** Сброс при входе: классическая форма, без накопленного вращения. */
  reset(): void {
    this.userRot.set(0, 0);
    this.rotVel.set(0, 0);
    this.excite = 0;
    this.form = 0;
  }

  /**
   * show 0..1 — насколько мы внутри; flash — вспышка от импульсов агентов;
   * pointer — курсор в NDC (атом в центре экрана).
   */
  update(dt: number, show: number, flash: number, still: boolean, pointer: Vector2): void {
    this.group.visible = show > 0.01;
    if (!this.group.visible) return;
    const live = still ? 0 : dt;
    this.time += live;
    const t = this.time;

    // Инерция вращения пользователя.
    if (!this.dragging) {
      this.userRot.x += this.rotVel.x * live;
      this.userRot.y += this.rotVel.y * live;
      this.rotVel.multiplyScalar(Math.exp(-2.2 * dt));
    }
    this.userRot.x = Math.max(-1.4, Math.min(1.4, this.userRot.x));

    // Курсор: атом чуть поворачивается к нему, близко к центру — ядро «греется».
    const onScreen = Math.abs(pointer.x) <= 1 && Math.abs(pointer.y) <= 1;
    this.lookCur.set(
      damp(this.lookCur.x, onScreen ? pointer.x : 0, 3, dt),
      damp(this.lookCur.y, onScreen ? pointer.y : 0, 3, dt),
    );
    const near = onScreen ? Math.max(0, 1 - Math.hypot(pointer.x, pointer.y) / 0.35) : 0;
    this.heat = damp(this.heat, near, 4, dt);
    this.excite *= Math.exp(-2.4 * dt);
    const ex = this.excite;

    this.group.scale.setScalar((0.6 + 0.6 * show) * (1 + 0.06 * ex));
    this.atom.rotation.set(
      0.35 + Math.sin(t * 0.3) * 0.12 + this.userRot.x - this.lookCur.y * 0.25,
      Math.sin(t * 0.21) * 0.35 + this.userRot.y + this.lookCur.x * 0.35,
      0,
    );
    this.cloud.rotation.y = t * 0.05 + this.userRot.y * 0.5;
    this.cloud.scale.setScalar(1 + 0.45 * ex + 0.08 * this.heat);

    this.nucleus.rotation.set(t * 0.4, t * 0.55, 0);
    const beat = 1 + 0.05 * Math.sin(t * 2.4) + flash * 0.2 + 0.12 * this.heat;
    this.nucleus.scale.setScalar(beat);
    this.nucleons.forEach((p) => {
      const j = (1 + 0.12 * Math.sin(t * 1.7 + p.phase)) * (1 + 2.2 * ex);
      p.mesh.position.set(p.home[0] * j, p.home[1] * j, p.home[2] * j);
      (p.mesh.material as MeshPhysicalMaterial).emissiveIntensity = 0.2 + 0.5 * this.heat + 0.8 * ex;
    });

    // Плавный переход между формами.
    const form = FORMS[this.form];
    this.flat = damp(this.flat, form.flat, 3, dt);
    const boost = 1 + 2.5 * ex + 0.6 * this.heat;
    this.orbits.forEach((o, i) => {
      const target = form.rot[i];
      o.rot.set(damp(o.rot.x, target[0], 3, dt), damp(o.rot.y, target[1], 3, dt), damp(o.rot.z, target[2], 3, dt));
      o.pivot.rotation.set(o.rot.x, o.rot.y, o.rot.z);
      o.pivot.scale.setScalar(1 + 0.25 * ex);
      o.ring.scale.set(1, this.flat, 1);

      o.head = (o.head + live * o.speed * boost) % 1;
      const a = o.head * Math.PI * 2;
      o.electron.position.set(Math.cos(a) * ORBIT_A, Math.sin(a) * ORBIT_A * this.flat, 0);
      o.electron.scale.setScalar(show * (1 + 0.5 * ex));
      for (const m of o.mats) {
        m.uniforms['uHead'].value = o.head;
        m.uniforms['uShow'].value = show * (1 + 0.4 * ex);
      }
    });
    this.cloud.material.uniforms['uTime'].value = t;
    this.cloud.material.uniforms['uShow'].value = show * (0.8 + 0.4 * ex);
  }
}
