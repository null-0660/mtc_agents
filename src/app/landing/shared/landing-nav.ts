import { Router } from '@angular/router';

/** Секции длинной главной: id элемента на странице. */
export type LandingSection = 'about' | 'how' | 'architecture';

export const LANDING_SECTIONS: { id: LandingSection; label: string }[] = [
  { id: 'about', label: 'О TRINITY' },
  { id: 'how', label: 'Как это работает' },
  { id: 'architecture', label: 'Архитектура' },
];

/** Плавно прокрутить к секции главной; с другой страницы — сначала перейти на главную. */
export async function goToSection(router: Router, id: LandingSection): Promise<void> {
  const onHome = router.url.split(/[?#]/)[0] === '/';
  if (!onHome) await router.navigate(['/'], { fragment: id });
  else history.replaceState(history.state, '', `${location.pathname}#${id}`);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() =>
    document.getElementById(id)?.scrollIntoView({ behavior: reduce || !onHome ? 'auto' : 'smooth', block: 'start' }),
  );
}
