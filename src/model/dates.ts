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

/** カレンダーの週の並び。mon＝月曜始まり、sun＝日曜始まり、wd＝平日のみ（月〜金） */
export type WeekLayout = 'mon' | 'sun' | 'wd';
export const WEEK_LAYOUTS: [WeekLayout, string][] = [['mon', '月曜始まり'], ['sun', '日曜始まり'], ['wd', '平日のみ（月〜金）']];
export const isWeekLayout = (v: unknown): v is WeekLayout => v === 'mon' || v === 'sun' || v === 'wd';

/** その日を含む週の先頭の日。既定は月曜（Backlog のカレンダーと同じ）。日曜始まりのときだけ日曜。 */
export function weekStart(d: Date, layout: WeekLayout = 'mon'): Date {
  const dow = layout === 'sun' ? d.getDay() : (d.getDay() + 6) % 7;
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -dow);
}

/** 週の先頭の日から、その週に並べる日（平日のみなら月〜金の5日）。 */
export function weekDays(start: Date, layout: WeekLayout = 'mon'): Date[] {
  return Array.from({ length: layout === 'wd' ? 5 : 7 }, (_, i) => addDays(start, i));
}

/**
 * その月の「最初の週」の先頭の日。月表示を開いたときに、この週をいちばん上に出す。
 * 平日のみで1日が土日のときは、1日を含む週にその月の日が出ないので、次の週。
 */
export function monthAnchor(base: Date, layout: WeekLayout = 'mon'): Date {
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = weekStart(first, layout);
  return layout === 'wd' && (first.getDay() === 0 || first.getDay() === 6) ? addDays(start, 7) : start;
}

/** その週が「何月の週」か（YYYY-MM）。週に並ぶ最後の日の月（月の最初の週が、その月の週になる）。 */
export function weekMonth(start: Date, layout: WeekLayout = 'mon'): string {
  const last = weekDays(start, layout).at(-1)!;
  return `${last.getFullYear()}-${pad(last.getMonth() + 1)}`;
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

export function weekGrid(base: Date, layout: WeekLayout = 'mon'): Date[] {
  return weekDays(weekStart(base, layout), layout);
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

/** 期限日の粗さ。w＝その週のうち、m＝その月のうち。無ければ、その日。 */
export type DuePrecision = 'w' | 'm';
export const isDuePrecision = (v: unknown): v is DuePrecision => v === 'w' || v === 'm';

/**
 * 「その週のうち」「その月のうち」の最後の日。Stock の期限日には、この日を入れる
 * （Stock の画面やアプリでは、その日が期限のタスクに見える）。週の最後は金曜。土日は、次の週の金曜。
 */
export function periodEnd(prec: DuePrecision, base: Date): Date {
  if (prec === 'm') return new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const day = base.getDay();
  return addDays(new Date(base.getFullYear(), base.getMonth(), base.getDate()), day === 6 ? 6 : day === 0 ? 5 : 5 - day);
}

/** 期限日（その期間の最後の日）から、その期間の最初の日。週は月曜、月は1日。 */
export function periodStart(prec: DuePrecision, deadline: Date): Date {
  return prec === 'm' ? new Date(deadline.getFullYear(), deadline.getMonth(), 1) : weekStart(deadline);
}

/** 粗い期限日の呼び方。「今週中」「来週中」「12/14 の週」「今月中」「来月中」「1 月中」。 */
export function dueLabel(deadline: string, prec: DuePrecision, today: Date): string {
  const d = parseYmd(deadline);
  if (prec === 'm') {
    const diff = (d.getFullYear() - today.getFullYear()) * 12 + d.getMonth() - today.getMonth();
    return diff === 0 ? '今月中' : diff === 1 ? '来月中' : `${d.getFullYear() === today.getFullYear() ? '' : `${d.getFullYear()}年`}${d.getMonth() + 1} 月中`;
  }
  const w = weekStart(d);
  const diff = Math.round((w.getTime() - weekStart(today).getTime()) / (7 * 86400000));
  return diff === 0 ? '今週中' : diff === 1 ? '来週中' : `${w.getMonth() + 1}/${w.getDate()} の週`;
}

/** 期限日の表示。粗さがあればその呼び方、無ければ 月/日。 */
export function dueText(deadline: string, prec: DuePrecision | undefined, today: Date): string {
  return prec ? dueLabel(deadline, prec, today) : deadline.slice(5).replace('-', '/');
}
