import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** Пользователь просил меньше движения — анимации пропускаем, контент виден сразу. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Общие параметры движения — те же ощущения, что у --ease-out в токенах. */
export const MOTION = {
  ease: 'expo.out',
  duration: 0.9,
  stagger: 0.08,
  shift: 28,
} as const;

export { gsap, ScrollTrigger };
