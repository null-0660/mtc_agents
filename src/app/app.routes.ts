import { Routes } from '@angular/router';
import { sessionGuard } from './core/guards/session.guard';

export const routes: Routes = [
  {
    path: 'workspace',
    canActivate: [sessionGuard],
    loadChildren: () => import('./workspace/workspace.routes').then((m) => m.WORKSPACE_ROUTES),
  },
  {
    path: '',
    loadChildren: () => import('./landing/landing.routes').then((m) => m.LANDING_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
