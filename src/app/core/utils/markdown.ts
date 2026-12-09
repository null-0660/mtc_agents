/**
 * Небольшой разбор Markdown базы знаний (ветка docs) в блоки — без innerHTML.
 * Поддержано: заголовки, абзацы, списки (вложенные отступом), таблицы, цитаты,
 * блоки кода (```lang, в т.ч. mermaid — показывается как код), разделители;
 * в тексте — **жирный**, *курсив*, `код`, [ссылка](url) и голые https://-ссылки.
 */

export interface Inline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  href?: string;
}

export interface ListItem {
  depth: number;
  ordered: boolean;
  marker: string;
  content: Inline[];
}

export type MdBlock =
  | { kind: 'heading'; level: number; content: Inline[] }
  | { kind: 'paragraph'; content: Inline[] }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { kind: 'quote'; content: Inline[] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'hr' };

const LIST_RE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

export function parseMarkdown(src: string): MdBlock[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: MdBlock[] = [];
  let para: string[] = [];

  const flush = () => {
    if (para.length) out.push({ kind: 'paragraph', content: parseInline(para.join(' ')) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flush();
      const lang = trimmed.slice(3).trim();
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i]);
      out.push({ kind: 'code', lang, text: code.join('\n') });
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush();
      out.push({ kind: 'hr' });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (h) {
      flush();
      out.push({ kind: 'heading', level: h[1].length, content: parseInline(h[2]) });
      continue;
    }
    if (trimmed.startsWith('|')) {
      flush();
      const rows: string[] = [];
      for (; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(lines[i].trim());
      i--;
      out.push(parseTable(rows));
      continue;
    }
    if (trimmed.startsWith('>')) {
      flush();
      const quote: string[] = [];
      for (; i < lines.length && lines[i].trim().startsWith('>'); i++) quote.push(lines[i].trim().replace(/^>\s?/, ''));
      i--;
      out.push({ kind: 'quote', content: parseInline(quote.join(' ')) });
      continue;
    }
    const li = LIST_RE.exec(line);
    if (li) {
      flush();
      const items: ListItem[] = [];
      for (; i < lines.length; i++) {
        const m = LIST_RE.exec(lines[i]);
        if (!m) break;
        const ordered = /\d/.test(m[2]);
        items.push({ depth: Math.floor(m[1].replace(/\t/g, '  ').length / 2), ordered, marker: ordered ? m[2] : '•', content: parseInline(m[3]) });
      }
      i--;
      out.push({ kind: 'list', items });
      continue;
    }
    para.push(trimmed);
  }
  flush();
  return out;
}

function parseTable(rows: string[]): MdBlock {
  const cells = (row: string) =>
    row
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => parseInline(c.trim()));
  const isDivider = (row: string) => /^\|?\s*:?-{2,}/.test(row);
  const [head, ...rest] = rows;
  return { kind: 'table', head: cells(head), rows: rest.filter((r) => !isDivider(r)).map(cells) };
}

/** Строка → куски текста с пометками bold / code / href. */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let bold = false;
  let italic = false;
  let buf = '';
  const push = (seg: Inline) => {
    if (seg.text) out.push(seg);
  };
  const flush = () => {
    push({ text: buf, bold: bold || undefined, italic: italic || undefined });
    buf = '';
  };

  for (let i = 0; i < s.length; i++) {
    const rest = s.slice(i);
    if (rest.startsWith('**')) {
      flush();
      bold = !bold;
      i++;
      continue;
    }
    // *курсив*: одиночная звёздочка, у которой есть пара дальше в строке
    if (s[i] === '*' && (italic || s.indexOf('*', i + 1) > i + 1)) {
      flush();
      italic = !italic;
      continue;
    }
    if (s[i] === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i) {
        flush();
        push({ text: s.slice(i + 1, end), code: true, bold: bold || undefined });
        i = end;
        continue;
      }
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    if (link) {
      flush();
      push({ text: link[1], href: safeHref(link[2]), bold: bold || undefined });
      i += link[0].length - 1;
      continue;
    }
    const url = /^https?:\/\/[^\s)]+/.exec(rest);
    if (url && (i === 0 || /[\s(]/.test(s[i - 1]))) {
      flush();
      push({ text: url[0], href: url[0], bold: bold || undefined });
      i += url[0].length - 1;
      continue;
    }
    buf += s[i];
  }
  flush();
  return out;
}

/** Только http(s) и относительные ссылки. */
function safeHref(href: string): string | undefined {
  return /^(https?:\/\/|\/|#|\.{0,2}\/?[\w-])/.test(href) && !/^\s*javascript:/i.test(href) ? href : undefined;
}

/** Текст без разметки — для краткого описания статьи. */
export function plainText(content: Inline[]): string {
  return content.map((c) => c.text).join('');
}
