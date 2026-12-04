import type { Task } from './task.model';

export interface Author {
  id: string;
  name: string;
  initials: string;
}

/** «Кто и когда» — подпись под задачей, комментарием, «Принять». */
export interface Stamp {
  by: Author;
  at: string; // ISO
}

export interface Session {
  /** Версия формата файла сессии. */
  version: 1;
  id: string;
  user: Author;
  createdAt: string;
  updatedAt: string;
  tasks: Task[];
}

export interface MergeResult {
  added: number;
  updated: number;
  kept: number;
}
