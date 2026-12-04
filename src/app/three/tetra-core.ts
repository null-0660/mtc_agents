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
 * Размеры — в координатах тетраэдра (радиус описанной сферы ≈ 1.45).
 */
const ORBIT_A = 0.21;
const ORBIT_B = 0.075;

const TRAIL_VERTEX = /* glsl */ `
  uniform float uHead;
  uniform float uPixelRatio;
  uniform float uShow;
  uniform float uDot;
  attribute float aAng;
  varying float vTrail;
  void main() {
    float d = fract(uHead - aAng);          // 0 у электрона, растёт к хвосту
    vTrail = exp(-d * 9.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uDot * uPixelRatio * (0.4 + 1.6 * vTrail) / -mv.z;
  }
`;

const TRAIL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uShow;
  uniform float uBase;
  varying float vTrail;
  void main() {
    float a = (uBase + 0.85 * vTrail) * uShow;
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
  electron: Mesh<SphereGeometry, MeshPhysicalMaterial>;
  mats: ShaderMaterial[];
  speed: number;
  phase: number;
}

export class TetraCore {
  readonly group = new Group();
  private readonly atom = new Group();
  private readonly nucleus = new Group();
  private readonly nucleons: { mesh: Mesh; home: [number, number, number]; phase: number }[] = [];
  private readonly orbits: Orbit[] = [];
  private readonly cloud: Points<BufferGeometry, ShaderMaterial>;
  private readonly mats: ShaderMaterial[] = [];
  private time = 0;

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
      pivot.rotation.z = (i * Math.PI) / 3;

      const pts = mobile ? 160 : 320;
      const pos: number[] = [];
      const ang: number[] = [];
      for (let k = 0; k < pts; k++) {
        const t = k / pts;
        pos.push(Math.cos(t * Math.PI * 2) * ORBIT_A, Math.sin(t * Math.PI * 2) * ORBIT_B, 0);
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
        uniforms: uniforms(0.22, 0),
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
      pivot.add(line, glow, electron);
      this.atom.add(pivot);
      this.mats.push(lineMat, glowMat);
      this.orbits.push({ pivot, electron, mats: [lineMat, glowMat], speed: 0.32 + i * 0.07, phase: i / 3 });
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

  /** show 0..1 — насколько мы внутри; flash — вспышка от импульсов агентов. */
  update(dt: number, show: number, flash: number, still: boolean): void {
    this.group.visible = show > 0.01;
    if (!this.group.visible) return;
    if (!still) this.time += dt;
    const t = this.time;

    this.group.scale.setScalar(0.6 + 0.6 * show);
    // Атом чуть покачивается — видно, что он объёмный.
    this.atom.rotation.set(0.35 + Math.sin(t * 0.3) * 0.12, Math.sin(t * 0.21) * 0.35, 0);
    this.cloud.rotation.y = t * 0.05;

    this.nucleus.rotation.set(t * 0.4, t * 0.55, 0);
    const beat = 1 + 0.05 * Math.sin(t * 2.4) + flash * 0.2;
    this.nucleus.scale.setScalar(beat);
    this.nucleons.forEach((p) => {
      const j = 1 + 0.12 * Math.sin(t * 1.7 + p.phase);
      p.mesh.position.set(p.home[0] * j, p.home[1] * j, p.home[2] * j);
    });

    for (const o of this.orbits) {
      const head = (o.phase + t * o.speed) % 1;
      const a = head * Math.PI * 2;
      o.electron.position.set(Math.cos(a) * ORBIT_A, Math.sin(a) * ORBIT_B, 0);
      o.electron.scale.setScalar(show);
      for (const m of o.mats) {
        m.uniforms['uHead'].value = head;
        m.uniforms['uShow'].value = show;
      }
    }
    this.cloud.material.uniforms['uTime'].value = t;
    this.cloud.material.uniforms['uShow'].value = show * 0.8;
  }
}
