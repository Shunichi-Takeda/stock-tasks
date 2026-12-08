import type { Task } from './types';

/**
 * 分析（1枚で状況が分かる画面）の集計。タスク管理でまず見るべき5つの問いに答える。
 *   1. いま、どれだけ抱えているか（未完了）
 *   2. 約束を守れているか（期限切れ・今週が期限）
 *   3. 止まっているものは無いか（しばらく動きが無い）
 *   4. 片付く速さは、増える速さに追いついているか（週ごとの追加と完了）
 *   5. どこに偏っているか（状態別・人別／プロジェクト別）
 */
export const STALE_DAYS = 14;
export const WEEKS = 8;

const DAY = 86_400_000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** その日を含む週の月曜（ローカル時刻） */
export function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export type Reason = 'late' | 'week' | 'stale';
export interface Attention { task: Task; reason: Reason; days: number }
export interface Week { start: string; label: string; added: number; done: number }
export interface Group { key: string; open: number; late: number; hours: number }

export interface Stats {
  open: number;
  late: number;
  thisWeek: number;
  stale: number;
  doneThisWeek: number;
  doneLastWeek: number;
  noDeadline: number;
  /** 未完了の予定工数の合計（h） */
  hours: number;
  /** 状態 id ごとの未完了件数 */
  byStatus: Map<string, number>;
  weeks: Week[];
  /** 先に見るべきタスク。期限切れ（古い順）→ 今週が期限（近い順）→ 動きが無い（長い順） */
  attention: Attention[];
}

export function computeStats(tasks: Task[], now: Date): Stats {
  const today = ymd(now);
  const mon = mondayOf(now);
  const weekEnd = ymd(new Date(mon.getTime() + 6 * DAY + DAY / 2));
  const staleBefore = now.getTime() - STALE_DAYS * DAY;
  const weeks: Week[] = [];
  for (let i = WEEKS - 1; i >= 0; i--) {
    const s = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7 * i);
    weeks.push({ start: ymd(s), label: `${s.getMonth() + 1}/${s.getDate()}`, added: 0, done: 0 });
  }
  const weekIndex = (iso: string | null): number => {
    if (!iso) return -1;
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) return -1;
    const s = ymd(mondayOf(t));
    return weeks.findIndex((w) => w.start === s);
  };

  const st: Stats = {
    open: 0, late: 0, thisWeek: 0, stale: 0, doneThisWeek: 0, doneLastWeek: 0, noDeadline: 0, hours: 0,
    byStatus: new Map(), weeks, attention: [],
  };
  for (const t of tasks) {
    const a = weekIndex(t.createdAt);
    if (a >= 0) weeks[a].added++;
    if (t.stockStatus === 'close') {
      const d = weekIndex(t.closedAt);
      if (d >= 0) weeks[d].done++;
      continue;
    }
    st.open++;
    st.hours += t.meta.est ?? 0;
    st.byStatus.set(t.status, (st.byStatus.get(t.status) ?? 0) + 1);
    const due = t.deadline ? t.deadline.slice(0, 10) : '';
    if (!due) st.noDeadline++;
    if (due && due < today) {
      st.late++;
      st.attention.push({ task: t, reason: 'late', days: Math.round((new Date(today).getTime() - new Date(due).getTime()) / DAY) });
    } else if (due && due <= weekEnd) {
      st.thisWeek++;
      st.attention.push({ task: t, reason: 'week', days: Math.round((new Date(due).getTime() - new Date(today).getTime()) / DAY) });
    } else if (!t.repeating) {
      // 繰り返しタスクは先の回が前もって作られているだけなので、「動きなし」には数えない
      const u = t.updatedAt ? new Date(t.updatedAt).getTime() : NaN;
      if (!Number.isNaN(u) && u < staleBefore) {
        st.stale++;
        st.attention.push({ task: t, reason: 'stale', days: Math.floor((now.getTime() - u) / DAY) });
      }
    }
  }
  st.doneThisWeek = weeks[WEEKS - 1].done;
  st.doneLastWeek = weeks[WEEKS - 2].done;
  const rank: Record<Reason, number> = { late: 0, week: 1, stale: 2 };
  st.attention.sort((x, y) => rank[x.reason] - rank[y.reason] || (x.reason === 'week' ? x.days - y.days : y.days - x.days));
  return st;
}

/** 未完了を、keys（1タスクが属するグループ。担当者なら複数）で分けて数える。多い順 */
export function groupOpen(tasks: Task[], now: Date, keys: (t: Task) => string[]): Group[] {
  const today = ymd(now);
  const m = new Map<string, Group>();
  for (const t of tasks) {
    if (t.stockStatus === 'close') continue;
    for (const key of keys(t)) {
      const g = m.get(key) ?? { key, open: 0, late: 0, hours: 0 };
      g.open++;
      if (t.deadline && t.deadline.slice(0, 10) < today) g.late++;
      g.hours += t.meta.est ?? 0;
      m.set(key, g);
    }
  }
  return [...m.values()].sort((a, b) => b.open - a.open);
}

/** 1行のまとめ。いちばん先に手を付けるべきことを、ふつうの言葉で言う */
export function headline(s: Stats): { tone: 'bad' | 'warn' | 'good'; text: string } {
  if (s.open === 0) return { tone: 'good', text: '未完了のタスクはありません。' };
  if (s.late > 0) return { tone: 'bad', text: `期限を過ぎたタスクが ${s.late} 件あります。まず、期限を決め直すか、片付けましょう。` };
  if (s.thisWeek > 0) return { tone: 'warn', text: `期限切れはありません。今週が期限のタスクが ${s.thisWeek} 件あります。` };
  if (s.stale > 0) return { tone: 'warn', text: `期限は守れています。${STALE_DAYS} 日以上動きの無いタスクが ${s.stale} 件あるので、まだ必要か見直しましょう。` };
  return { tone: 'good', text: '期限切れも、止まっているタスクもありません。順調です。' };
}
