import { chatMode, noteMode } from './scheme';
import type { Config, Fields, ProjectDef, Scheme, Task, TaskMeta } from './types';

/**
 * 複数人で同時に使ったときに、他の人の変更を巻き戻さないための突き合わせ。
 * どちらも「画面を開いたときの内容（base）」と比べて、自分が実際に変えた所だけを書く。
 */

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sameSet = (a: readonly (string | number)[] | undefined, b: readonly (string | number)[] | undefined) =>
  same([...(a ?? [])].sort(), [...(b ?? [])].sort());

export interface PatchLike {
  title?: string;
  note?: string;
  status?: string;
  deadline?: string | null;
  ownerIds?: number[];
  requesterId?: number;
  meta?: Partial<TaskMeta>;
  stockId?: number;
}

/** 画面を開いたときのタスク（base）と同じ値の項目を、patch から外す。 */
export function changedOnly<P extends PatchLike>(patch: P, base: Task): P {
  const out: P = { ...patch };
  if (out.title !== undefined && out.title === base.title) delete out.title;
  if (out.note !== undefined && out.note === base.note) delete out.note;
  if (out.status !== undefined && out.status === base.status) delete out.status;
  if (out.deadline !== undefined && (out.deadline || null) === (base.deadline || null)) delete out.deadline;
  if (out.ownerIds !== undefined && sameSet(out.ownerIds, base.ownerIds)) delete out.ownerIds;
  if (out.requesterId !== undefined && out.requesterId === base.requesterId) delete out.requesterId;
  if (out.stockId !== undefined && out.stockId === base.stockId) delete out.stockId;
  if (out.meta) {
    const meta: Partial<TaskMeta> = {};
    for (const k of Object.keys(out.meta) as (keyof TaskMeta)[]) {
      const mine = out.meta[k];
      const was = base.meta[k];
      const eq = k === 'cats' ? sameSet(mine as string[] | undefined, was as string[] | undefined) : same(mine, was);
      if (!eq) (meta as Record<string, unknown>)[k] = mine;
    }
    if (Object.keys(meta).length) out.meta = meta;
    else delete out.meta;
  }
  return out;
}

const LABEL: Record<string, string> = {
  title: '件名', note: '備考', status: '状態', deadline: '期限', ownerIds: '担当者', requesterId: '依頼者',
  start: '開始日', est: '予定工数', prio: '優先度', cats: 'カテゴリ', proj: 'プロジェクト', chat: 'メッセージ', stockId: 'ノート', parent: '親タスク', due: '期限日の粗さ', dept: '部署',
};

/**
 * 自分が変えた項目のうち、開いた後に他の人も別の値に変えていたもの（自分の値で上書きすることになる項目）の名前。
 * now は書く直前に読み直したタスク。並び順（rank）は奪い合っても困らないので数えない。
 */
export function overwritten(patch: PatchLike, base: Task, now: Task): string[] {
  const hit: string[] = [];
  const check = (key: string, was: unknown, cur: unknown, mine: unknown, set = false) => {
    if (mine === undefined) return;
    const eq = set ? sameSet : same;
    if (!eq(was as never, cur as never) && !eq(cur as never, mine as never)) hit.push(LABEL[key]);
  };
  check('title', base.title, now.title, patch.title);
  check('note', base.note, now.note, patch.note);
  check('status', base.status, now.status, patch.status);
  if (patch.deadline !== undefined) check('deadline', base.deadline || null, now.deadline || null, patch.deadline || null);
  check('ownerIds', base.ownerIds, now.ownerIds, patch.ownerIds, true);
  check('requesterId', base.requesterId, now.requesterId, patch.requesterId);
  check('stockId', base.stockId, now.stockId, patch.stockId);
  for (const k of Object.keys(patch.meta ?? {}) as (keyof TaskMeta)[]) {
    if (k === 'rank' || k === 'status' || !LABEL[k]) continue;
    const eq = k === 'cats' ? sameSet : same;
    const [was, cur, mine] = [base.meta[k], now.meta[k], patch.meta![k]];
    if (!eq(was as never, cur as never) && !eq(cur as never, mine as never)) hit.push(LABEL[k]);
  }
  return hit;
}

const pickList = <T,>(base: T | undefined, mine: T, theirs: T | undefined): T => (theirs === undefined || !same(base, mine) ? mine : theirs);

function mergeScheme(base: Scheme | undefined, mine: Scheme, theirs: Scheme | undefined): Scheme {
  const cal = pickList(base?.cal ?? '', mine.cal ?? '', theirs ? theirs.cal ?? '' : undefined);
  const nn = pickList(base ? noteMode(base) : undefined, noteMode(mine), theirs ? noteMode(theirs) : undefined);
  const nc = pickList(base ? chatMode(base) : undefined, chatMode(mine), theirs ? chatMode(theirs) : undefined);
  // 優先する部署は、空なら項目ごと持たない
  const depts = pickList(base?.depts ?? [], mine.depts ?? [], theirs ? theirs.depts ?? [] : undefined);
  return {
    statuses: pickList(base?.statuses, mine.statuses, theirs?.statuses),
    priorities: pickList(base?.priorities, mine.priorities, theirs?.priorities),
    categories: pickList(base?.categories, mine.categories, theirs?.categories),
    ...(depts.length ? { depts } : {}),
    ...(cal ? { cal: cal as Scheme['cal'] } : {}),
    ...(nn !== 'all' ? { notifyNote: nn } : {}),
    ...(nc !== 'close' ? { notifyChat: nc } : {}),
  };
}

/**
 * 設定の突き合わせ。base＝設定画面を開いたときの設定、mine＝保存しようとしている設定、theirs＝いま保存されている設定。
 * 自分が変えていない所は theirs のまま残す。同じ所を両方が変えていたら mine。
 * 単位: 項目を使うかどうかは1項目ずつ、プロジェクトは1件ずつ、一式はステータス・優先度・カテゴリの一覧ごと。
 */
export function mergeConfig(base: Config, mine: Config, theirs: Config): Config {
  const fields = { ...theirs.fields } as Fields;
  for (const k of Object.keys(mine.fields) as (keyof Fields)[]) if (mine.fields[k] !== base.fields[k]) fields[k] = mine.fields[k];

  const baseIds = base.projects.map((p) => p.id);
  const mineIds = mine.projects.map((p) => p.id);
  const byId = (xs: ProjectDef[]) => new Map(xs.map((p) => [p.id, p]));
  const [b, m, t] = [byId(base.projects), byId(mine.projects), byId(theirs.projects)];
  const item = (id: string): ProjectDef | null => {
    const [pb, pm, pt] = [b.get(id), m.get(id), t.get(id)];
    if (pb && !pm) return null; // 自分が消した
    if (pb && !pt) return pm && !same(pb, pm) ? pm : null; // 他の人が消した。自分が手を入れていたら残す
    if (!pm) return pt ?? null; // 他の人が足した
    if (!pt) return pm; // 自分が足した
    return same(pb, pm) ? pt : pm;
  };
  // 並びは、自分が並べ替えていれば自分の順、そうでなければ今の順。相手側にしか無いものは後ろに足す
  const reordered = !same(mineIds.filter((id) => b.has(id)), baseIds.filter((id) => m.has(id)));
  const theirIds = theirs.projects.map((p) => p.id);
  const order = reordered ? [...mineIds, ...theirIds.filter((id) => !m.has(id))] : [...theirIds, ...mineIds.filter((id) => !t.has(id))];
  const projects = order.map(item).filter((p): p is ProjectDef => !!p);

  const schemes: Record<string, Scheme> = {};
  for (const p of projects) {
    const sm = mine.schemes[p.id];
    const st = theirs.schemes[p.id];
    if (sm) schemes[p.id] = mergeScheme(base.schemes[p.id], sm, st);
    else if (st) schemes[p.id] = st;
  }
  return { version: 2, projects, fields, base: mergeScheme(base.base, mine.base, theirs.base), schemes };
}
