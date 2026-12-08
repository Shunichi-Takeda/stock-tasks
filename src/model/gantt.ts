import { addDays, parseYmd, periodStart, ymd } from './dates';
import { NO_PROJECT } from './scheme';
import type { Config, Member, Task } from './types';

/**
 * ガントの1行に描くもの。日付はどれも YYYY-MM-DD（両端を含む）。
 * - solid: 開始日〜期限日（はっきり決まっている部分）
 * - fuzzy: 「今週中」「今月中」のように、この期間のどこかまでに終わればよい部分
 * - late: 期限を過ぎてから今日までの、遅れている分
 * - milestone: 期限日だけがあるタスクの、その日
 */
export interface Bar {
  solid?: { from: string; to: string };
  fuzzy?: { from: string; to: string };
  late?: { from: string; to: string };
  milestone?: string;
  done: boolean;
}

const prev = (d: string) => ymd(addDays(parseYmd(d), -1));
const next = (d: string) => ymd(addDays(parseYmd(d), 1));

/** 開始日も期限日も無いタスクは null（ガントには描けないので、「日付なし」に出す）。 */
export function barOf(t: Task, today: string): Bar | null {
  const d = t.deadline ?? undefined;
  // 期限日より後の開始日は、無いものとして扱う
  const s = t.meta.start && (!d || t.meta.start <= d) ? t.meta.start : undefined;
  if (!s && !d) return null;
  const bar: Bar = { done: t.stockStatus === 'close' };
  if (d && t.meta.due) {
    const win = ymd(periodStart(t.meta.due, parseYmd(d)));
    const from = s && s > win ? s : win;
    bar.fuzzy = { from, to: d };
    if (s && s < from) bar.solid = { from: s, to: prev(from) };
  } else if (d && s) bar.solid = { from: s, to: d };
  else if (d) bar.milestone = d;
  else bar.solid = { from: s!, to: s! };
  if (!bar.done && d && d < today) bar.late = { from: next(d), to: today };
  return bar;
}

/** 棒の左端と右端（遅れの分は含めない） */
export function extent(b: Bar): { from: string; to: string } {
  const from = b.solid?.from ?? b.fuzzy?.from ?? b.milestone!;
  const to = b.fuzzy?.to ?? b.solid?.to ?? b.milestone!;
  return { from, to };
}

export type GanttBy = 'proj' | 'owner';
export type GanttRow =
  | { kind: 'group'; key: string; label: string; color?: string; count: number; late: number }
  | { kind: 'task'; task: Task; bar: Bar; depth: 0 | 1; group: string };

/**
 * ガントの行。プロジェクトごと（または担当者ごと）にまとめ、その中は 親 → 子 の順、始まる日の早い順。
 * members は、担当者でまとめるときの並び（優先する部署の順に並べたもの）。
 */
export function ganttRows(tasks: Task[], config: Config, members: Member[], by: GanttBy, today: string): { rows: GanttRow[]; undated: Task[] } {
  const bars = new Map<number, Bar>();
  const undated: Task[] = [];
  for (const t of tasks) {
    const b = barOf(t, today);
    if (b) bars.set(t.id, b);
    else undated.push(t);
  }
  const keyOf = (t: Task) => (by === 'proj' ? t.project ?? NO_PROJECT : String(t.ownerIds[0] ?? 0));
  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!bars.has(t.id)) continue;
    const k = keyOf(t);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const order: { key: string; label: string; color?: string }[] =
    by === 'proj'
      ? [...config.projects.map((p) => ({ key: p.id, label: p.name, color: p.color })), { key: NO_PROJECT, label: '（プロジェクトなし）' }]
      : [...members.map((m) => ({ key: String(m.id), label: m.name })), { key: '0', label: '（担当者なし）' }];
  // 一覧に居ない人（退職者など）が担当のタスクも落とさない
  for (const k of groups.keys()) if (!order.some((o) => o.key === k)) order.push({ key: k, label: `#${k}` });

  const first = (t: Task) => extent(bars.get(t.id)!).from;
  const byStart = (a: Task, b: Task) => first(a).localeCompare(first(b)) || a.id - b.id;
  const rows: GanttRow[] = [];
  for (const g of order) {
    const list = groups.get(g.key);
    if (!list?.length) continue;
    const ids = new Set(list.map((t) => t.id));
    const isChild = (t: Task) => t.meta.parent != null && ids.has(t.meta.parent);
    rows.push({ kind: 'group', key: g.key, label: g.label, color: g.color, count: list.length, late: list.filter((t) => bars.get(t.id)!.late).length });
    for (const t of list.filter((x) => !isChild(x)).sort(byStart)) {
      rows.push({ kind: 'task', task: t, bar: bars.get(t.id)!, depth: 0, group: g.key });
      for (const c of list.filter((x) => x.meta.parent === t.id).sort(byStart)) rows.push({ kind: 'task', task: c, bar: bars.get(c.id)!, depth: 1, group: g.key });
    }
  }
  return { rows, undated };
}
