import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { LandingShellComponent } from './shell/landing-shell.component';
import { LandingSection } from './shared/landing-nav';
import { loginGuard } from '../core/guards/session.guard';

/** Старые адреса разделов ведут на секции длинной главной. */
const toSection = (id: LandingSection) => () => inject(Router).createUrlTree(['/'], { fragment: id });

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
        path: 'login',
        title: 'Вход · TRINITY',
        data: { pose: 'hero' },
        canActivate: [loginGuard],
        loadComponent: () => import('../auth/login.page').then((m) => m.LoginPage),
      },
      { path: 'about', redirectTo: toSection('about') },
      { path: 'how-it-works', redirectTo: toSection('how') },
      { path: 'architecture', redirectTo: toSection('architecture') },
    ],
  },
];
