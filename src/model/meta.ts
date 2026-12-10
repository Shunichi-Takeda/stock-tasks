import { isDuePrecision } from './dates';
import { schemeOf } from './scheme';
import type { Config, StatusDef, StockTask, Task, TaskMeta } from './types';

/**
 * 拡張項目は、Stock のタスクの備考の末尾に1行で持つ。
 *   例: [st:{"s":"doing","sd":"2026-12-08","h":4,"p":"high","c":["api"]}]
 * タスクごとに独立しているので、他人の編集と上書きし合わない。
 * 拡張を入れていない人が Stock の画面で備考を書き換えても、この行を消さない限り残る。
 */
const LINE = /\n?\[st:(\{.*\})\]\s*$/s;

interface Wire {
  s?: string;
  sd?: string;
  h?: number;
  ah?: number;
  p?: string;
  c?: string[];
  k?: string;
  o?: number;
  j?: string;
  m?: number;
  mi?: number;
  mt?: string;
  mn?: number;
  pa?: number;
  dp?: string;
  dt?: number;
}

export function splitComment(comment: string | null): { note: string; meta: TaskMeta } {
  const text = comment ?? '';
  const m = text.match(LINE);
  if (!m) return { note: text, meta: {} };
  try {
    const w = JSON.parse(m[1]) as Wire;
    const meta: TaskMeta = {};
    if (typeof w.s === 'string') meta.status = w.s;
    if (typeof w.sd === 'string') meta.start = w.sd;
    if (typeof w.h === 'number') meta.est = w.h;
    if (typeof w.ah === 'number') meta.act = w.ah;
    if (typeof w.p === 'string') meta.prio = w.p;
    if (Array.isArray(w.c)) meta.cats = w.c.filter((x) => typeof x === 'string');
    if (typeof w.k === 'string') meta.src = w.k;
    if (typeof w.o === 'number') meta.rank = w.o;
    if (typeof w.j === 'string') meta.proj = w.j;
    if (typeof w.m === 'number' && Number.isInteger(w.m) && w.m > 0) meta.chat = w.m;
    if (meta.chat && typeof w.mi === 'number') meta.chatMsg = w.mi;
    if (meta.chat && typeof w.mt === 'string') meta.chatText = w.mt;
    if (meta.chat && w.mn === 1) meta.chatNative = true;
    if (typeof w.pa === 'number' && Number.isInteger(w.pa) && w.pa > 0) meta.parent = w.pa;
    if (isDuePrecision(w.dp)) meta.due = w.dp;
    if (typeof w.dt === 'number' && Number.isInteger(w.dt) && w.dt > 0) meta.dept = w.dt;
    return { note: text.slice(0, m.index).replace(/\s+$/, ''), meta };
  } catch {
    // 壊れた行は備考として扱い、触らない
    return { note: text, meta: {} };
  }
}

export function joinComment(note: string, meta: TaskMeta): string {
  const w: Wire = {};
  if (meta.status) w.s = meta.status;
  if (meta.start) w.sd = meta.start;
  if (meta.est != null && !Number.isNaN(meta.est)) w.h = meta.est;
  if (meta.act != null && !Number.isNaN(meta.act)) w.ah = meta.act;
  if (meta.prio) w.p = meta.prio;
  if (meta.cats && meta.cats.length) w.c = meta.cats;
  if (meta.src) w.k = meta.src;
  if (meta.rank != null && !Number.isNaN(meta.rank)) w.o = meta.rank;
  if (meta.proj) w.j = meta.proj;
  if (meta.chat) w.m = meta.chat;
  if (meta.chat && meta.chatMsg) w.mi = meta.chatMsg;
  if (meta.chat && meta.chatText) w.mt = meta.chatText.slice(0, 60);
  if (meta.chat && meta.chatNative) w.mn = 1;
  if (meta.parent) w.pa = meta.parent;
  if (meta.due) w.dp = meta.due;
  if (meta.dept) w.dt = meta.dept;
  const body = note.replace(/\s+$/, '');
  if (Object.keys(w).length === 0) return body;
  return (body ? body + '\n' : '') + `[st:${JSON.stringify(w)}]`;
}

/**
 * 表示上のステータスを決める。Stock 側の open / close を正とし、
 * 拡張のステータスがそれと食い違うとき（Stock の画面で完了・再開された）は Stock 側に合わせる。
 */
export function resolveStatus(stockStatus: 'open' | 'close', metaStatus: string | undefined, config: { statuses: StatusDef[] }): string {
  const wantClosed = stockStatus === 'close';
  const def = config.statuses.find((s) => s.id === metaStatus);
  if (def && def.closed === wantClosed) return def.id;
  const fallback = config.statuses.find((s) => s.closed === wantClosed) ?? config.statuses[0];
  return fallback.id;
}

/** 課題キーの頭（最後の「-数字」より前）。例: STOCK_DEV-12 → STOCK_DEV */
export const keyPrefix = (key: string | undefined) => key?.match(/^(.+)-\d+$/)?.[1] ?? '';

/**
 * タスクのプロジェクトを決める。明示（meta.proj）を優先し、
 * 無ければ取り込み元のキーの頭がプロジェクトのキーと同じものに入れる。
 */
export function resolveProject(meta: TaskMeta, config: Config): string | null {
  if (meta.proj && config.projects.some((p) => p.id === meta.proj)) return meta.proj;
  const prefix = keyPrefix(meta.src).toLowerCase();
  if (!prefix) return null;
  return config.projects.find((p) => p.key && p.key.trim().toLowerCase() === prefix)?.id ?? null;
}

export function toTask(t: StockTask, config: Config): Task {
  const { note, meta: stored } = splitComment(t.comment);
  // 使わない設定の項目は、画面では無いものとして扱う（備考の中の値は消さない）
  const f = config.fields;
  const meta: TaskMeta = { ...stored };
  if (!f.start) delete meta.start;
  if (!f.est) delete meta.est;
  delete meta.act; // 実績工数は画面から外した（備考の中の値は消さない）
  if (!f.prio) delete meta.prio;
  if (!f.cats) delete meta.cats;
  const project = resolveProject(meta, config);
  return {
    id: t.id,
    title: t.title ?? '',
    note,
    stockStatus: t.status,
    status: resolveStatus(t.status, meta.status, schemeOf(config, project)),
    deadline: t.deadline || null,
    deadlineTime: t.deadline_time || null,
    requesterId: t.requester_id ?? null,
    ownerIds: (t.owners ?? []).map((o) => o.id),
    starred: !!t.is_stared,
    closedAt: t.closed_at ?? null,
    createdAt: t.created_at ?? null,
    updatedAt: t.updated_at ?? null,
    stockId: t.stock_id ?? null,
    stockTitle: t.stock?.title ?? null,
    groupId: t.stock?.group_id ?? null,
    repeating: !!t.task_repeat_group_id,
    project,
    meta,
  };
}
