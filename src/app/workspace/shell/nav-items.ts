export interface NavItem {
  path: string;
  label: string;
  /** Символ-иконка (◈ ▦ ✓ ◎ ↗ ≡). */
  icon: string;
  /** Бейдж: число задач на проверке. */
  badge?: 'review';
  exact?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/workspace/chat', label: 'Чат с командой', icon: '◈' },
  { path: '/workspace/dashboard', label: 'Dashboard', icon: '▦' },
  { path: '/workspace/board', label: 'Задачи', icon: '✓', badge: 'review' },
  { path: '/workspace/architecture', label: 'Architecture', icon: '◎' },
  { path: '/workspace/agents', label: 'Запуски агентов', icon: '↗' },
  { path: '/workspace/knowledge', label: 'Документация', icon: '≡' },
  { path: '/workspace/history', label: 'История', icon: '↺' },
  { path: '/workspace/settings', label: 'Настройки', icon: '⚙' },
];

/** Вкладки топбара («Обзор команды · Доска задач · Артефакты · История»). */
export const TOP_TABS: NavItem[] = [
  { path: '/workspace/dashboard', label: 'Обзор команды', icon: '' },
  { path: '/workspace/board', label: 'Доска задач', icon: '' },
  { path: '/workspace/knowledge', label: 'База знаний', icon: '' },
  { path: '/workspace/history', label: 'История', icon: '' },
];
