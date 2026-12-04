import { Routes } from '@angular/router';
import { LandingShellComponent } from './shell/landing-shell.component';

/** data.pose — поза тетраэдра для страницы (см. three/tetra-poses.ts). */
export const LANDING_ROUTES: Routes = [
  {
    path: '',
    component: LandingShellComponent,
    children: [
      {
        path: '',
        title: 'TRINITY — AI-команда для работы с данными',
        data: { pose: 'hero' },
        loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'about',
        title: 'О TRINITY',
        data: { pose: 'about' },
        loadComponent: () => import('./about/about.page').then((m) => m.AboutPage),
      },
      {
        path: 'how-it-works',
        title: 'Как это работает · TRINITY',
        data: { pose: 'how' },
        loadComponent: () => import('./how-it-works/how-it-works.page').then((m) => m.HowItWorksPage),
      },
      {
        path: 'architecture',
        title: 'Архитектура · TRINITY',
        data: { pose: 'hidden' },
        loadComponent: () => import('./architecture/landing-architecture.page').then((m) => m.LandingArchitecturePage),
      },
    ],
  },
];
