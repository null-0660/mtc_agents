import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';

/*
 * Стеклянная оболочка тетраэдра: грани почти прозрачные в центре и плотнее к краям
 * (френель), по стеклу время от времени пробегает блик. Цвета — из CSS-токенов.
 */
const VERTEX = /* glsl */ `
  attribute vec3 aBary;
  varying vec3 vBary;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec3 vWorld;

  void main() {
    vBary = aBary;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mv = viewMatrix * world;
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uShine;
  uniform float uOpacity;
  uniform float uSweep;
  uniform float uScale;
  uniform vec3 uCenter;
  varying vec3 vBary;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec3 vWorld;

  void main() {
    // Френель: грань, повёрнутая боком к камере, — плотнее и светлее.
    float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
    float fres = pow(1.0 - facing, 2.0);
    // У рёбер стекло толще — светлая кромка.
    float edge = 1.0 - smoothstep(0.0, 0.07, min(min(vBary.x, vBary.y), vBary.z));
    // Блик — диагональная полоса, пробегающая по стеклу.
    vec3 rel = vWorld - uCenter;
    float d = (rel.x * 0.8 + rel.y * 0.6) / uScale - uSweep;
    float streak = smoothstep(0.22, 0.0, abs(d)) * 0.7 + smoothstep(0.06, 0.0, abs(d - 0.35)) * 0.5;

    // Тело стекла — лёгкий холодный оттенок, кромка и боковые грани плотнее,
    // блик — светлая полоса поверх тонированного стекла.
    float body = 0.1 + fres * 0.3 + edge * 0.45;
    vec3 col = mix(uTint, uShine, clamp(streak * 1.2, 0.0, 1.0));
    float a = clamp(body + streak * 0.35, 0.0, 0.85) * uOpacity;
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

export class GlassShell {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private time = Math.random() * 3;

  constructor(vertices: Vector3[], tint: Color, shine: Color, private readonly still: boolean) {
    const tri = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 1],
      [1, 3, 2],
    ];
    const pos: number[] = [];
    const bary: number[] = [];
    tri.forEach((t) => {
      t.forEach((i) => pos.push(vertices[i].x, vertices[i].y, vertices[i].z));
      bary.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
    });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('aBary', new Float32BufferAttribute(bary, 3));
    geo.computeVertexNormals();

    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          uTint: { value: tint.clone() },
          uShine: { value: shine.clone() },
          uOpacity: { value: 1 },
          uSweep: { value: -3 },
          uScale: { value: 1 },
          uCenter: { value: new Vector3() },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.mesh.renderOrder = -2;
  }

  /** scale — масштаб сцены (поза), чтобы блик проходил всю фигуру при любом размере. */
  update(dt: number, scale: number): void {
    const u = this.mesh.material.uniforms;
    u['uScale'].value = Math.max(0.05, scale);
    this.mesh.getWorldPosition(u['uCenter'].value);
    if (this.still) return;
    // Блик раз в ~5 секунд проходит через стекло.
    this.time += dt;
    const cycle = 5.2;
    u['uSweep'].value = -2.2 + ((this.time % cycle) / cycle) * 6;
  }

  get opacity(): number {
    return this.mesh.material.uniforms['uOpacity'].value;
  }

  set opacity(o: number) {
    this.mesh.material.uniforms['uOpacity'].value = o;
  }
}
