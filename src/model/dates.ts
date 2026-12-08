export const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** その日を含む週の月曜（Backlog のカレンダーと同じ月曜始まり）。 */
export function weekStart(d: Date): Date {
  const dow = (d.getDay() + 6) % 7;
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -dow);
}

/** 月表示に並べる日（月曜始まり、前後の月の端も含む週単位）。 */
export function monthGrid(base: Date): Date[] {
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const start = weekStart(first);
  const end = addDays(weekStart(last), 6);
  const days: Date[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export function weekGrid(base: Date): Date[] {
  const start = weekStart(base);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * いろいろな書き方の日付を YYYY-MM-DD にする。読めなければ ''。
 * 対応: 2026/12/07、2026-12-07 10:00、07/Dec/26 3:00 PM（JIRA）、ISO 8601
 */
export function normalizeDate(raw: string | undefined | null): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[/ -]([A-Za-z]{3})[A-Za-z]*[/ -](\d{2,4})/);
  if (m) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
      m[2].toLowerCase(),
    );
    if (mon >= 0) {
      const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
      return `${y}-${pad(mon + 1)}-${pad(+m[1])}`;
    }
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? '' : ymd(new Date(t));
}
