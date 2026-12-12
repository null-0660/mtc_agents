/** Логика тепловой карты активности (как у GitHub): периоды, сетка по неделям, уровни насыщенности. */

export type HeatPeriod = 'week' | 'month' | 'quarter' | 'year';

export const HEAT_PERIODS: { id: HeatPeriod; label: string; days: number }[] = [
  { id: 'week', label: '7 дней', days: 7 },
  { id: 'month', label: 'Месяц', days: 30 },
  { id: 'quarter', label: '3 месяца', days: 91 },
  { id: 'year', label: 'Год', days: 365 },
];

/** Число уровней насыщенности, включая «нет задач» (токены --heat-0 … --heat-5). */
export const HEAT_LEVELS = 6;

export interface HeatCell {
  /** Ключ дня YYYY-MM-DD (местное время). */
  key: string;
  date: Date;
  count: number;
  /** 0 — нет задач, 1…5 — насыщенность относительно самого активного дня периода. */
  level: number;
  /** День раньше начала работы с TRINITY — не закрашивается. */
  before: boolean;
}

export interface HeatGrid {
  /** Столбцы-недели; в каждой 7 дней сверху вниз (пн … вс); null — день вне периода. */
  weeks: (HeatCell | null)[][];
  /** Подписи месяцев над столбцами: индекс столбца → название. */
  months: { col: number; label: string }[];
  total: number;
}

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября',
  'октября', 'ноября', 'декабря'];
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Понедельник = 0 … воскресенье = 6. */
function weekday(d: Date): number {
  return (d.getDay() + 6) % 7;
}

function level(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(HEAT_LEVELS - 1, Math.max(1, Math.ceil((count / max) * (HEAT_LEVELS - 1))));
}

/** Дни периода, заканчивающегося сегодня (по возрастанию даты). */
export function periodCells(counts: Map<string, number>, days: number, today: Date, start: Date | null): HeatCell[] {
  const end = startOfDay(today);
  const first = addDays(end, -(days - 1));
  const since = start ? startOfDay(start) : null;
  const raw = Array.from({ length: days }, (_, i) => {
    const date = addDays(first, i);
    const key = dayKey(date);
    return { key, date, count: counts.get(key) ?? 0, before: !!since && date < since };
  });
  const max = Math.max(0, ...raw.map((c) => c.count));
  return raw.map((c) => ({ ...c, level: level(c.count, max) }));
}

/** Сетка как у GitHub: столбцы — недели, в столбце дни сверху вниз с понедельника. */
export function weekGrid(cells: HeatCell[]): HeatGrid {
  const weeks: (HeatCell | null)[][] = [];
  const months: { col: number; label: string }[] = [];
  let col: (HeatCell | null)[] = Array(7).fill(null);
  let lastMonth = -1;
  cells.forEach((c, i) => {
    const wd = weekday(c.date);
    if (i > 0 && wd === 0) {
      weeks.push(col);
      col = Array(7).fill(null);
    }
    col[wd] = c;
    if (c.date.getMonth() !== lastMonth && (wd === 0 || i === 0)) {
      months.push({ col: weeks.length, label: MONTHS_SHORT[c.date.getMonth()] });
      lastMonth = c.date.getMonth();
    }
  });
  weeks.push(col);
  return { weeks, months, total: cells.reduce((s, c) => s + c.count, 0) };
}

/** «1 выполненная задача», «3 выполненные задачи», «5 выполненных задач». */
export function doneTasksText(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} выполненная задача`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} выполненные задачи`;
  return `${n} выполненных задач`;
}

/** «12 декабря». */
export function dayLabel(d: Date): string {
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}
