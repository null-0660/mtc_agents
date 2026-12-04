import { AgentId } from './agent.model';

export type KnowledgeCategory = 'data' | 'process' | 'ml' | 'engineering';

export interface KnowledgeArticle {
  slug: string;
  title: string;
  category: KnowledgeCategory;
  summary: string;
  /** Абзацы; строки, начинающиеся с «- », — пункты списка; с «## » — подзаголовки; с «`» — код. */
  body: string[];
  tags: string[];
  /** Какие агенты читают статью перед задачей. */
  usedBy: AgentId[];
  updatedAt: string;
}

export const KNOWLEDGE_CATEGORY_LABEL: Record<KnowledgeCategory, string> = {
  data: 'Данные',
  process: 'Процесс',
  ml: 'ML',
  engineering: 'Инженерия',
};
