/**
 * Поза тетраэдра на экране.
 * x, y — смещение центра в долях половины экрана (-1…1, как NDC), scale — масштаб, visible — рисовать ли.
 */
export interface TetraPose {
  x: number;
  y: number;
  scale: number;
  visible: boolean;
}

export type TetraPoseName = 'hero' | 'about' | 'cycle' | 'how' | 'cta' | 'hidden' | 'panel';

const DESKTOP: Record<TetraPoseName, TetraPose> = {
  hero: { x: 0.42, y: -0.06, scale: 1, visible: true },
  about: { x: 0.36, y: -0.1, scale: 1.12, visible: true },
  how: { x: -0.46, y: -0.06, scale: 0.94, visible: true },
  cta: { x: 0, y: -0.1, scale: 1.12, visible: true },
  hidden: { x: 0, y: -0.1, scale: 0.001, visible: false },
  cycle: { x: 0, y: -0.1, scale: 0.001, visible: false },
  panel: { x: 0, y: -0.02, scale: 1.25, visible: true },
};

/** На телефоне тетраэдр всегда над текстом и меньше. */
const MOBILE: Record<TetraPoseName, TetraPose> = {
  hero: { x: 0, y: 0.42, scale: 0.62, visible: true },
  about: { x: 0, y: 0.46, scale: 0.66, visible: true },
  how: { x: 0, y: 0.5, scale: 0.55, visible: true },
  cta: { x: 0, y: 0.38, scale: 0.7, visible: true },
  hidden: { x: 0, y: 0.4, scale: 0.001, visible: false },
  cycle: { x: 0, y: 0.4, scale: 0.001, visible: false },
  panel: { x: 0, y: 0, scale: 0.9, visible: true },
};

export function resolvePose(name: TetraPoseName, mobile: boolean): TetraPose {
  return (mobile ? MOBILE : DESKTOP)[name];
}
