import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

/** Пользователь просил меньше движения — анимации пропускаем, контент виден сразу. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Общие параметры движения. */
export const MOTION = {
  ease: 'expo.out',
  duration: 1.1,
  stagger: 0.1,
  shift: 64,
} as const;

/** Что сбрасывать после анимации, чтобы не оставлять inline-стилей. */
export const CLEAR = 'transform,opacity,visibility,filter';

/**
 * Плавно «досчитывает» все числа внутри строки: «0%» → «80%», «0/0» → «72/72».
 * from — прежние числа (по умолчанию нули). Возвращает tween (или null, если анимировать нечего).
 */
export function countUp(
  text: string,
  set: (value: string) => void,
  from: number[] = [],
  duration = 1.2,
): gsap.core.Tween | null {
  const target = (text.match(/\d+/g) ?? []).map(Number);
  const start = target.map((_, i) => from[i] ?? 0);
  if (reducedMotion() || !target.length || target.every((n, i) => n === start[i])) {
    set(text);
    return null;
  }
  const state = { p: 0 };
  return gsap.to(state, {
    p: 1,
    duration,
    ease: 'power3.out',
    onUpdate: () => {
      let i = 0;
      set(
        text.replace(/\d+/g, () => {
          const n = start[i] + (target[i] - start[i]) * state.p;
          i++;
          return String(Math.round(n));
        }),
      );
    },
    onComplete: () => set(text),
  });
}

export { gsap, ScrollTrigger, SplitText };
