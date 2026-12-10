/**
 * タスクの変更を、タスクのノートや、タスクに付けたメッセージのグループに知らせる。
 * ボードやガントで続けて動かしても連投しないよう、少し待ってから知らせ先ごとに 1 件にまとめる。
 * - 同じタスクを何度変えても、最初の値と最後の値だけを比べる（元に戻したら知らせない）
 * - 同じ知らせ先のタスクは、まとめて 1 件（親を動かして子も動いたときも 1 件）
 * - 何を知らせるかは知らせ先ごとに決める（withChanges: 状態・開始日の変更、withClose: 作成・完了・再開）。
 *   ノートの完了・再開は Stock が自分で知らせるので、ノートには withClose を付けない
 * - 宛先（to）にメンションし、未読と通知はその人たちだけに付ける。宛先がいなければ知らせない
 */
export interface Seen {
  /** 状態の名前 */
  status: string;
  /** Stock 側で完了になっているか */
  closed: boolean;
  /** 開始日 YYYY-MM-DD。無ければ '' */
  start: string;
}

/** 知らせ先。chat はメッセージグループ（reply があれば、そのメッセージへの返信にする） */
export type Dest = { kind: 'note'; id: number } | { kind: 'chat'; id: number; reply?: number };

export interface Change {
  taskId: number;
  dest: Dest;
  title: string;
  /** メンションする人（自分を除いた後） */
  to: number[];
  /** 状態・開始日の変更を知らせるか */
  withChanges: boolean;
  /** 作成・完了・再開を知らせるか */
  withClose: boolean;
  /** 作ったときは null */
  before: Seen | null;
  after: Seen;
}

export interface Item {
  title: string;
  first: Seen | null;
  last: Seen;
  withChanges?: boolean;
  withClose?: boolean;
}

interface Entry extends Item {
  dest: Dest;
  to: number[];
}

const day = (s: string, now: Date) => {
  if (!s) return 'なし';
  const [y, m, d] = s.split('-').map(Number);
  return y === now.getFullYear() ? `${m}/${d}` : `${y}/${m}/${d}`;
};

export const destKey = (d: Dest) => `${d.kind}:${d.id}`;

/** 1 つのタスクの、知らせる内容。verb は「作成しました」など、lines は変えた項目。知らせるものが無ければ null */
export function describe(e: Item, now: Date): { verb: string; short: string; lines: string[] } | null {
  const changes = e.withChanges ?? true;
  const close = e.withClose ?? false;
  const lines: string[] = [];
  if (!e.first) return close ? { verb: '作成しました', short: '作成', lines } : null;
  if (changes && e.first.status !== e.last.status && e.first.closed === e.last.closed) lines.push(`状態: ${e.first.status} → ${e.last.status}`);
  if (changes && e.first.start !== e.last.start) lines.push(`開始日: ${day(e.first.start, now)} → ${day(e.last.start, now)}`);
  if (close && e.first.closed !== e.last.closed) {
    return e.last.closed ? { verb: '完了しました', short: '完了', lines } : { verb: '対応中に戻しました', short: '対応中に戻す', lines };
  }
  return lines.length ? { verb: '更新しました', short: '', lines } : null;
}

/** 1 つの知らせ先の文面。知らせるものが無ければ null */
export function messageOf(entries: Item[], now: Date): string | null {
  const hit = entries.map((e) => ({ title: e.title, d: describe(e, now) })).filter((x) => x.d) as { title: string; d: NonNullable<ReturnType<typeof describe>> }[];
  if (!hit.length) return null;
  if (hit.length === 1) return [`タスク「${hit[0].title}」を${hit[0].d.verb}`, ...hit[0].d.lines.map((l) => `・${l}`)].join('\n');
  const verb = hit.every((x) => x.d.verb === hit[0].d.verb) ? hit[0].d.verb : '更新しました';
  return [
    `タスク ${hit.length} 件を${verb}`,
    ...hit.map((x) => {
      const parts = [...(x.d.short && verb === '更新しました' ? [x.d.short] : []), ...x.d.lines];
      return parts.length ? `・「${x.title}」 ${parts.join('、')}` : `・「${x.title}」`;
    }),
  ].join('\n');
}

export class Announcer {
  private entries = new Map<string, Entry>();
  private timers = new Map<string, { timer: ReturnType<typeof setTimeout>; since: number }>();

  /**
   * wait: 最後の変更から、この時間だけ手が止まったら投稿する。
   * maxWait: 変え続けていても、最初の変更からこの時間が過ぎたら投稿する。
   */
  constructor(
    private send: (dest: Dest, message: string, mentionIds: number[]) => Promise<void>,
    private wait = 30_000,
    private maxWait = 120_000,
  ) {}

  record(c: Change): void {
    const key = destKey(c.dest);
    const id = `${c.taskId}@${key}`;
    const e = this.entries.get(id);
    if (e) {
      Object.assign(e, { last: c.after, title: c.title, to: c.to, dest: c.dest, withChanges: c.withChanges, withClose: c.withClose });
    } else {
      // ノート・メッセージを付け替えた後は、新しい知らせ先の分として数え直す（キーが変わる）
      this.entries.set(id, { dest: c.dest, title: c.title, to: c.to, withChanges: c.withChanges, withClose: c.withClose, first: c.before, last: c.after });
    }
    const now = Date.now();
    const t = this.timers.get(key);
    if (t) clearTimeout(t.timer);
    const since = t?.since ?? now;
    const delay = Math.max(0, Math.min(this.wait, since + this.maxWait - now));
    this.timers.set(key, { since, timer: setTimeout(() => void this.flush(key), delay) });
  }

  get pending(): number {
    return this.timers.size;
  }

  async flush(key: string): Promise<void> {
    const t = this.timers.get(key);
    if (t) clearTimeout(t.timer);
    this.timers.delete(key);
    const mine: Entry[] = [];
    for (const [id, e] of this.entries) {
      if (destKey(e.dest) !== key) continue;
      mine.push(e);
      this.entries.delete(id);
    }
    const now = new Date();
    // 宛先がいないタスクは知らせない（メンションする相手がいないと、グループの全員に届いてしまう）
    const told = mine.filter((e) => e.to.length && describe(e, now));
    const message = messageOf(told, now);
    const ids = [...new Set(told.flatMap((e) => e.to))];
    if (!message || !ids.length) return;
    // 返信にするのは、まとめた全部が同じメッセージに付いているときだけ
    const replies = new Set(told.map((e) => (e.dest.kind === 'chat' ? e.dest.reply ?? 0 : 0)));
    const dest = told[0].dest.kind === 'chat' ? { ...told[0].dest, reply: replies.size === 1 ? told[0].dest.reply : undefined } : told[0].dest;
    await this.send(dest, message, ids);
  }

  /** 待っている分を、すぐに投稿する（画面を離れるとき） */
  flushAll(): Promise<void[]> {
    return Promise.all([...this.timers.keys()].map((k) => this.flush(k)));
  }
}
