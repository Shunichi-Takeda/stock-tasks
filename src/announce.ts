/**
 * 状態（完了・再開を除く）と開始日の変更を、タスクのノートのメッセージに知らせる。
 * ボードやガントで続けて動かしても連投しないよう、少し待ってからノートごとに 1 件にまとめる。
 * - 同じタスクを何度変えても、最初の値と最後の値だけを比べる（元に戻したら知らせない）
 * - 同じノートのタスクは、まとめて 1 件（親を動かして子も動いたときも 1 件）
 * - 完了・再開は Stock が自分で知らせるので、ここでは知らせない
 * - 知らせるのはタスクの依頼者だけ（メンションし、ほかの人には未読も通知も付けない）。
 *   依頼者が自分か、いないタスクは知らせない
 */
export interface Seen {
  /** 状態の名前 */
  status: string;
  /** Stock 側で完了になっているか */
  closed: boolean;
  /** 開始日 YYYY-MM-DD。無ければ '' */
  start: string;
}

export interface Change {
  taskId: number;
  stockId: number;
  title: string;
  requesterId: number | null;
  before: Seen;
  after: Seen;
}

interface Entry {
  stockId: number;
  title: string;
  requesterId: number | null;
  first: Seen;
  last: Seen;
}

const day = (s: string, now: Date) => {
  if (!s) return 'なし';
  const [y, m, d] = s.split('-').map(Number);
  return y === now.getFullYear() ? `${m}/${d}` : `${y}/${m}/${d}`;
};

/** 1 つのタスクの、知らせる変更（無ければ空） */
export function linesOf(e: { first: Seen; last: Seen }, now: Date): string[] {
  const out: string[] = [];
  if (e.first.status !== e.last.status && e.first.closed === e.last.closed) out.push(`状態: ${e.first.status} → ${e.last.status}`);
  if (e.first.start !== e.last.start) out.push(`開始日: ${day(e.first.start, now)} → ${day(e.last.start, now)}`);
  return out;
}

/** ノート 1 つ分の文面。知らせる変更が無ければ null */
export function messageOf(entries: { title: string; first: Seen; last: Seen }[], now: Date): string | null {
  const hit = entries.map((e) => ({ title: e.title, lines: linesOf(e, now) })).filter((x) => x.lines.length);
  if (!hit.length) return null;
  if (hit.length === 1) return [`タスク「${hit[0].title}」を更新しました`, ...hit[0].lines.map((l) => `・${l}`)].join('\n');
  return [`タスク ${hit.length} 件を更新しました`, ...hit.map((x) => `・「${x.title}」 ${x.lines.join('、')}`)].join('\n');
}

export class Announcer {
  private entries = new Map<number, Entry>();
  private timers = new Map<number, { timer: ReturnType<typeof setTimeout>; since: number }>();

  /**
   * wait: 最後の変更から、この時間だけ手が止まったら投稿する。
   * maxWait: 変え続けていても、最初の変更からこの時間が過ぎたら投稿する。
   */
  constructor(
    private send: (stockId: number, message: string, mentionIds: number[]) => Promise<void>,
    private me: () => number,
    private wait = 30_000,
    private maxWait = 120_000,
  ) {}

  record(c: Change): void {
    const e = this.entries.get(c.taskId);
    // ノートを付け替えた後は、新しいノートの分として数え直す
    if (e && e.stockId === c.stockId) {
      e.last = c.after;
      e.title = c.title;
      e.requesterId = c.requesterId;
    } else {
      this.entries.set(c.taskId, { stockId: c.stockId, title: c.title, requesterId: c.requesterId, first: c.before, last: c.after });
    }
    const now = Date.now();
    const t = this.timers.get(c.stockId);
    if (t) clearTimeout(t.timer);
    const since = t?.since ?? now;
    const delay = Math.max(0, Math.min(this.wait, since + this.maxWait - now));
    this.timers.set(c.stockId, { since, timer: setTimeout(() => void this.flush(c.stockId), delay) });
  }

  get pending(): number {
    return this.timers.size;
  }

  async flush(stockId: number): Promise<void> {
    const t = this.timers.get(stockId);
    if (t) clearTimeout(t.timer);
    this.timers.delete(stockId);
    const mine: Entry[] = [];
    for (const [id, e] of this.entries) {
      if (e.stockId !== stockId) continue;
      mine.push(e);
      this.entries.delete(id);
    }
    const now = new Date();
    const me = this.me();
    // 依頼者が自分か、いないタスクは知らせない（メンションする相手がいないと、ノートの全員に届いてしまう）
    const told = mine.filter((e) => e.requesterId && e.requesterId !== me && linesOf(e, now).length);
    const message = messageOf(told, now);
    const ids = [...new Set(told.map((e) => e.requesterId as number))];
    if (message && ids.length) await this.send(stockId, message, ids);
  }

  /** 待っている分を、すぐに投稿する（画面を離れるとき） */
  flushAll(): Promise<void[]> {
    return Promise.all([...this.timers.keys()].map((id) => this.flush(id)));
  }
}
