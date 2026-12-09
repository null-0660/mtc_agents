import { Routes } from '@angular/router';
import { WorkspaceShellComponent } from './shell/workspace-shell.component';

/** data.section / data.title — крошки и заголовок топбара. */
export const WORKSPACE_ROUTES: Routes = [
  {
    path: '',
    component: WorkspaceShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'chat' },
      {
        path: 'chat',
        title: 'Чат с командой · TRINITY',
        data: { section: 'Чат / задача', title: 'Новый чат' },
        loadComponent: () => import('./chat/chat.page').then((m) => m.ChatPage),
        children: [
          { path: '', loadComponent: () => import('./chat/chat-empty.component').then((m) => m.ChatEmptyComponent) },
          { path: ':id', loadComponent: () => import('./chat/chat-thread.component').then((m) => m.ChatThreadComponent) },
        ],
      },
      {
        path: 'dashboard',
        title: 'Dashboard · TRINITY',
        data: { section: 'Рабочее пространство', title: 'Dashboard' },
        loadComponent: () => import('./dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'board',
        title: 'Доска задач · TRINITY',
        data: { section: 'Рабочее пространство', title: 'Доска задач' },
        loadComponent: () => import('./board/board.page').then((m) => m.BoardPage),
      },
      {
        path: 'task/:id',
        title: 'Задача · TRINITY',
        data: { section: 'Задачи', title: 'Карточка задачи' },
        loadComponent: () => import('./task/task.page').then((m) => m.TaskPage),
      },
      {
        path: 'agents',
        title: 'Агенты · TRINITY',
        data: { section: 'Рабочее пространство', title: 'Запуски агентов' },
        loadComponent: () => import('./agents/agents.page').then((m) => m.AgentsPage),
      },
      {
        path: 'architecture',
        title: 'Architecture · TRINITY',
        data: { section: 'Рабочее пространство', title: 'Architecture' },
        loadComponent: () => import('./architecture/workspace-architecture.page').then((m) => m.WorkspaceArchitecturePage),
      },
      {
        path: 'knowledge',
        title: 'База знаний · TRINITY',
        data: { section: 'Документация', title: 'База знаний' },
        loadComponent: () => import('./knowledge/knowledge.page').then((m) => m.KnowledgePage),
      },
      {
        path: 'knowledge/:slug',
        title: 'База знаний · TRINITY',
        data: { section: 'Документация', title: 'База знаний' },
        loadComponent: () => import('./knowledge/knowledge.page').then((m) => m.KnowledgePage),
      },
      {
        path: 'history',
        title: 'История · TRINITY',
        data: { section: 'Рабочее пространство', title: 'История' },
        loadComponent: () => import('./history/history.page').then((m) => m.HistoryPage),
      },
      {
        path: 'settings',
        title: 'Настройки · TRINITY',
        data: { section: 'Аккаунт', title: 'Настройки' },
        loadComponent: () => import('./settings/settings.page').then((m) => m.SettingsPage),
      },
    ],
  },
];
