import { BufferGeometry, Color, Float32BufferAttribute, Mesh, Object3D, PlaneGeometry, Points, ShaderMaterial, Vector2 } from 'three';

export interface SandDunesOptions {
  mobile: boolean;
  reducedMotion: boolean;
  pixelRatio: number;
  /** Цвета из CSS-токенов. */
  sand: Color;
  rose: Color;
  ink: Color;
  light: Color;
  bg: Color;
}

/*
 * Дюны у нижнего края экрана. Рисуются в экранных координатах (uv 0..1), поэтому
 * всегда лежат внизу при любой позе тетраэдра.
 *  — гребни медленно ползут по ветру, в порывы быстрее;
 *  — с гребней сдувает тонкую песчаную дымку;
 *  — курсор над дюнами — как ветер: песок тянется к нему, с гребня под курсором срывается песок;
 *  — под тетраэдром песок чуть приподнимается — он «парит» над дюнами.
 */
const DUNE_CHUNK = /* glsl */ `
  uniform float uDuneFlow;
  uniform float uAspect;
  uniform vec2 uMouse;      // uv курсора
  uniform float uMouseHeat; // 0..1 — насколько активно двигается курсор
  uniform vec2 uTetra;      // uv центра тетраэдра под ним

  float baseRidge(float x, int i) {
    float base = i == 0 ? 0.21 : (i == 1 ? 0.15 : 0.085);
    float amp = i == 0 ? 0.028 : (i == 1 ? 0.036 : 0.044);
    float sp = i == 0 ? 0.45 : (i == 1 ? 0.8 : 1.3);
    float sd = float(i) * 1.7;
    float o = uDuneFlow * sp;
    return base + amp * (0.55 * sin(x * 1.25 - o + sd)
                       + 0.3 * sin(x * 2.6 - o * 1.3 + sd * 2.0)
                       + 0.15 * sin(x * 5.1 - o * 1.9 + sd * 3.0));
  }

  // Гребень с учётом курсора: песок вытягивается навстречу курсору, если тот рядом сверху.
  float ridge(float x, int i) {
    float h = baseRidge(x, i);
    float mx = uMouse.x * uAspect * 2.0;
    float dx = x - mx;
    float near = exp(-dx * dx * 3.0);
    float above = uMouse.y - h;
    float pull = near * smoothstep(0.3, 0.0, above) * smoothstep(-0.04, 0.0, above);
    float layerK = i == 2 ? 1.0 : (i == 1 ? 0.6 : 0.35);
    return h + pull * (0.03 + 0.035 * uMouseHeat) * layerK;
  }
`;

const DUNE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

const DUNE_FRAGMENT = /* glsl */ `
  ${DUNE_CHUNK}
  uniform float uDunes;
  uniform vec3 uC0;
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uShade;
  uniform vec3 uLight;
  uniform vec3 uBg;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    float x = vUv.x * uAspect * 2.0;
    float y = vUv.y;

    // Лёгкая песчаная дымка над дальней дюной — глубина.
    float h0 = ridge(x, 0);
    float haze = smoothstep(0.09, 0.0, y - h0) * 0.35;
    vec3 col = uC0;
    float alpha = haze;

    for (int i = 0; i < 3; i++) {
      float h = ridge(x, i);
      float below = h - y;
      if (below < -0.004) continue;
      vec3 c = i == 0 ? uC0 : (i == 1 ? uC1 : uC2);

      // Освещение склона: свет слева сверху.
      float slope = (ridge(x + 0.015, i) - ridge(x - 0.015, i)) / 0.03;
      c = mix(c, uLight, clamp(-slope * 0.35, 0.0, 0.22));
      c = mix(c, uShade, clamp(slope * 0.6, 0.0, 0.32));

      // Мягкий градиент: у гребня светлее, ниже — плотнее.
      c = mix(c, uShade, smoothstep(0.0, 0.1, below) * 0.16);
      c = mix(c, uLight, smoothstep(0.008, 0.0, below) * 0.8);

      // Рябь идёт вдоль склона дюны.
      float rip = sin(below * 120.0 + sin(x * 1.6 + float(i) * 2.0) * 2.5 + x * 1.5);
      c = mix(c, uShade, smoothstep(0.3, 1.0, rip) * 0.09 * smoothstep(0.004, 0.03, below));

      // Дальние дюны тонут в фоне (воздушная перспектива).
      c = mix(c, uBg, i == 0 ? 0.18 : (i == 1 ? 0.06 : 0.0));

      // Зерно.
      c *= 0.985 + 0.03 * hash(floor(gl_FragCoord.xy) + float(i) * 17.0);

      float a = smoothstep(-0.0015, 0.0015, below);
      col = mix(col, c, a);
      alpha = max(alpha, a);
    }
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha * uDunes);
    #include <colorspace_fragment>
  }
`;

/** Песчаная дымка, сдуваемая с гребней. */
const CREST_VERTEX = /* glsl */ `
  ${DUNE_CHUNK}
  uniform float uFlow;
  uniform float uGust;
  uniform float uPixelRatio;
  uniform float uDunes;
  attribute vec4 aSeed;   // x0, фаза жизни, скорость, слой
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float s = fract(aSeed.y + uFlow * aSeed.z * 5.0);
    int layer = aSeed.w < 0.65 ? 2 : 1;
    float x0 = aSeed.x;
    float xw = x0 * uAspect * 2.0;
    float h = ridge(xw, layer);

    // Курсор и тетраэдр рядом — песок срывается сильнее.
    float dm = abs(x0 - uMouse.x) * uAspect;
    float mouse = exp(-dm * dm * 25.0) * smoothstep(0.35, 0.0, uMouse.y - h) * (0.3 + 0.7 * uMouseHeat);
    float dt = abs(x0 - uTetra.x) * uAspect;
    float tetra = exp(-dt * dt * 30.0) * 0.5;
    float lift = 0.035 + 0.07 * uGust + 0.16 * mouse + 0.05 * tetra;

    float xu = fract(x0 + s * (0.06 + 0.1 * uGust + 0.05 * mouse));
    float y = h + s * s * lift + sin(s * 9.0 + aSeed.y * 40.0) * 0.003;
    gl_Position = vec4(xu * 2.0 - 1.0, y * 2.0 - 1.0, 0.998, 1.0);
    gl_PointSize = max(1.0, aSize * uPixelRatio);
    vColor = aColor;
    vAlpha = sin(3.14159 * s) * (0.15 + 0.5 * uGust + 0.8 * mouse + 0.3 * tetra) * uDunes;
  }
`;

const DOT_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.15, r) * min(vAlpha, 1.0) * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }
`;

export class SandDunes {
  readonly objects: Object3D[];
  /** Сила порыва 0..1 — сцена качает тетраэдр вместе с ветром. */
  gust = 0;
  private time = 0;
  private boost = 0;
  private dunes = 0;
  private dunesTarget = 0;
  private mute = 1;
  private heat = 0;
  private readonly lastMouse = new Vector2(-10, -10);
  private readonly u = {
    uFlow: { value: 0 },
    uDuneFlow: { value: 0 },
    uGust: { value: 0 },
    uAspect: { value: 1 },
    uMouse: { value: new Vector2(-10, -10) },
    uMouseHeat: { value: 0 },
    uTetra: { value: new Vector2(-10, -10) },
    uPixelRatio: { value: 1 },
    uOpacity: { value: 1 },
    uDunes: { value: 0 },
  };

  constructor(private readonly opts: SandDunesOptions) {
    this.u.uPixelRatio.value = opts.pixelRatio;
    const { sand, rose, ink, light, bg } = opts;

    const dunes = new Mesh(
      new PlaneGeometry(2, 2),
      this.material(DUNE_VERTEX, DUNE_FRAGMENT, {
        uC0: { value: sand.clone().lerp(light, 0.15) },
        uC1: { value: sand.clone().lerp(rose, 0.4) },
        uC2: { value: sand.clone().lerp(rose, 0.72) },
        uShade: { value: rose.clone().lerp(ink, 0.3) },
        uLight: { value: light.clone() },
        uBg: { value: bg.clone() },
      }),
    );
    dunes.renderOrder = -20;

    const n = opts.mobile ? 900 : 2600;
    const seed: number[] = [];
    const size: number[] = [];
    const color: number[] = [];
    const palette = [sand.clone().lerp(rose, 0.6), rose.clone(), rose.clone().lerp(ink, 0.2)];
    for (let i = 0; i < n; i++) {
      seed.push(Math.random(), Math.random(), 0.6 + Math.random() * 0.8, Math.random());
      size.push(0.9 + Math.random() * 0.8);
      const c = palette[Math.floor(Math.random() * palette.length)];
      color.push(c.r, c.g, c.b);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aSeed', new Float32BufferAttribute(seed, 4));
    geo.setAttribute('aSize', new Float32BufferAttribute(size, 1));
    geo.setAttribute('aColor', new Float32BufferAttribute(color, 3));
    const crest = new Points(geo, this.material(CREST_VERTEX, DOT_FRAGMENT));
    crest.renderOrder = -19;

    this.objects = [dunes, crest];
    this.objects.forEach((o) => (o.frustumCulled = false));
  }

  private material(vertexShader: string, fragmentShader: string, extra: Record<string, { value: unknown }> = {}) {
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...this.u, ...extra },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
  }

  /** Короткий порыв — от скролла, клика, раскрутки. */
  puff(strength: number): void {
    this.boost = Math.min(1, this.boost + strength);
  }

  /** Приглушить дюны (0..1), например пока камера внутри тетраэдра. */
  setMute(m: number): void {
    this.mute = m;
  }

  /** 0..1 — видимость дюн. */
  setDunes(v: number): void {
    this.dunesTarget = v;
  }

  /**
   * pointer — курсор в NDC (за экраном — 10,10), tetra — центр тетраэдра в NDC.
   */
  update(dt: number, aspect: number, pointer: Vector2, tetra: Vector2): void {
    const u = this.u;
    u.uAspect.value = aspect;
    const mouse = u.uMouse.value.set((pointer.x + 1) / 2, (pointer.y + 1) / 2);
    u.uTetra.value.set((tetra.x + 1) / 2, (tetra.y + 1) / 2);

    // «Жар» курсора: растёт, пока мышь движется, и плавно остывает.
    const moved = this.lastMouse.distanceTo(mouse);
    this.lastMouse.copy(mouse);
    this.heat = Math.min(1, this.heat * Math.exp(-1.5 * dt) + Math.min(moved, 0.05) * 6);
    u.uMouseHeat.value = this.heat;

    this.dunes += (this.dunesTarget - this.dunes) * (1 - Math.exp(-2.5 * dt));
    u.uDunes.value = this.dunes * this.mute;
    this.objects.forEach((o) => (o.visible = u.uDunes.value > 0.01));
    if (this.opts.reducedMotion) return;

    this.time += dt;
    const t = this.time;
    const base = 0.5 + 0.3 * Math.sin(t * 0.21) + 0.2 * Math.sin(t * 0.53 + 1.3);
    this.boost *= Math.exp(-0.7 * dt);
    const target = Math.min(1, base * base + this.boost);
    this.gust += (target - this.gust) * (1 - Math.exp(-2 * dt));
    u.uFlow.value += dt * (0.02 + 0.045 * this.gust);
    u.uDuneFlow.value += dt * (0.05 + 0.12 * this.gust);
    u.uGust.value = this.gust;
  }

  setOpacity(o: number): void {
    this.u.uOpacity.value = o;
  }
}
