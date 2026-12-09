import { AgentId, KnowledgeArticle, KnowledgeCategory } from '../models';
import { parseMarkdown, plainText } from '../utils/markdown';
import sources from './knowledge_base/01_sources.md';
import tables from './knowledge_base/02_tables.md';
import qualityRules from './knowledge_base/03_quality_rules.md';
import teamRules from './knowledge_base/04_team_rules.md';
import dataMarts from './knowledge_base/05_data_marts.md';
import mlModels from './knowledge_base/06_ml_models.md';
import architecture from './knowledge_base/07_system_architecture.md';

/**
 * База знаний команды — файлы knowledge_base/ из ветки docs, без изменений.
 * Обновить: git show origin/docs:knowledge_base/<файл>.md > src/app/core/data/knowledge_base/<файл>.md
 * Здесь только метаданные для списка: категория, кто читает, метки, дата последнего коммита файла.
 */
interface KbFile {
  slug: string;
  markdown: string;
  category: KnowledgeCategory;
  usedBy: AgentId[];
  tags: string[];
  updatedAt: string;
}

const ALL_AGENTS: AgentId[] = ['analyst', 'data_engineer', 'ml_engineer'];

const FILES: KbFile[] = [
  { slug: '01_sources', markdown: sources, category: 'data', usedBy: ALL_AGENTS, tags: ['users', 'ads', 'rtb_requests', 'impressions'], updatedAt: '2026-12-09' },
  { slug: '02_tables', markdown: tables, category: 'data', usedBy: ALL_AGENTS, tags: ['users', 'ads', 'rtb_requests', 'impressions', 'схема'], updatedAt: '2026-12-08' },
  { slug: '03_quality_rules', markdown: qualityRules, category: 'process', usedBy: ['analyst'], tags: ['quality', 'полнота', 'уникальность'], updatedAt: '2026-12-09' },
  { slug: '04_team_rules', markdown: teamRules, category: 'process', usedBy: ['orchestrator', ...ALL_AGENTS], tags: ['статусы', 'метки', 'git'], updatedAt: '2026-12-09' },
  { slug: '05_data_marts', markdown: dataMarts, category: 'engineering', usedBy: ['data_engineer'], tags: ['de', 'витрины', 'загрузка'], updatedAt: '2026-12-09' },
  { slug: '06_ml_models', markdown: mlModels, category: 'ml', usedBy: ['ml_engineer'], tags: ['ml', 'ctr', 'признаки'], updatedAt: '2026-12-09' },
  { slug: '07_system_architecture', markdown: architecture, category: 'engineering', usedBy: ['orchestrator'], tags: ['архитектура'], updatedAt: '2026-12-08' },
];

/** Статья, на которую ведёт «Помощь и поддержка». */
export const KB_HELP_SLUG = '04_team_rules';

const SUMMARY_MAX = 220;

function toArticle(f: KbFile): KnowledgeArticle {
  const lines = f.markdown.replace(/\r\n?/g, '\n').split('\n');
  const titleAt = lines.findIndex((l) => /^#\s+/.test(l));
  const title = titleAt >= 0 ? lines[titleAt].replace(/^#\s+/, '').trim() : f.slug;
  const body = titleAt >= 0 ? [...lines.slice(0, titleAt), ...lines.slice(titleAt + 1)] : lines;
  const first = parseMarkdown(body.join('\n')).find((b) => b.kind === 'paragraph' || b.kind === 'quote');
  const text = first && 'content' in first ? plainText(first.content) : '';
  const summary = text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX).trimEnd()}…` : text;
  return { slug: f.slug, title, category: f.category, summary, body, tags: f.tags, usedBy: f.usedBy, updatedAt: f.updatedAt };
}

export const KNOWLEDGE_ARTICLES: KnowledgeArticle[] = FILES.map(toArticle);

/** Какие статьи читает агент перед задачей (для шага «Читаю базу знаний»). */
export function kbFilesFor(agent: AgentId): string[] {
  return FILES.filter((f) => f.usedBy.includes(agent)).map((f) => `${f.slug}.md`);
}
