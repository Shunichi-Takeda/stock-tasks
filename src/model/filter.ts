import { ymd } from './dates';
import { NO_PROJECT } from './scheme';
import type { Task } from './types';

export { NO_PROJECT };

export type View = 'board' | 'cal' | 'gantt' | 'dash';
export type CalMode = 'month' | 'week';

/** 画面の状態。すべて URL のハッシュに載せるので、URL を渡せば同じ画面が開く。 */
export interface ViewState {
  view: View;
  /** 担当者。'me' は自分、0 は未割り当て */
  owners: (number | 'me')[];
  /** 依頼者（誰から）。'me' は自分、0 は依頼者なし。空は絞らない */
  requesters: (number | 'me')[];
  statuses: string[];
  priorities: string[];
  categories: string[];
  /** プロジェクトの id。NO_PROJECT は「プロジェクトなし」 */
  projects: string[];
  folders: number[];
  q: string;
  /** 完了を含める（ボードでは完了の列を出す） */
  closed: boolean;
  calMode: CalMode;
  /** カレンダーの基準日 YYYY-MM-DD。空なら今日 */
  date: string;
  /** 分析で見る対象。''＝自分、'u:<id>'＝その人、'j:<id>'＝そのプロジェクト（'j:-' はプロジェクトなし） */
  dash: string;
  /** ガントのまとめ方（プロジェクトごと・担当者ごと）と、横の幅（週・月・3か月） */
  gBy: 'proj' | 'owner';
  gScale: 'w' | 'm' | 'q';
  /** 開いているタスク */
  task: number | null;
  /** 依頼のやり取りで絞る。'got'＝人から頼まれた（依頼者が自分以外）、'gave'＝自分が人に頼んだ（担当が自分だけではない）。空は絞らない */
  who: '' | 'got' | 'gave';
  /** 期限を過ぎた未完了だけ */
  late: boolean;
}

/** 1段目の「用途」の切り替え。'' は 2段目で担当者・依頼者を細かく選んでいて、どれにも当たらないとき */
export type Purpose = 'mine' | 'got' | 'gave' | 'all' | '';

export function purposeOf(s: ViewState): Purpose {
  if (s.who === 'got') return s.owners.length === 1 && s.owners[0] === 'me' && !s.requesters.length ? 'got' : '';
  if (s.who === 'gave') return !s.owners.length && s.requesters.length === 1 && s.requesters[0] === 'me' ? 'gave' : '';
  if (s.requesters.length) return '';
  if (!s.owners.length) return 'all';
  return s.owners.length === 1 && s.owners[0] === 'me' ? 'mine' : '';
}

/** 用途を選んだときの、担当者・依頼者・やり取りの値 */
export function purposePatch(p: Exclude<Purpose, ''>): Pick<ViewState, 'owners' | 'requesters' | 'who'> {
  if (p === 'mine') return { owners: ['me'], requesters: [], who: '' };
  if (p === 'got') return { owners: ['me'], requesters: [], who: 'got' };
  if (p === 'gave') return { owners: [], requesters: ['me'], who: 'gave' };
  return { owners: [], requesters: [], who: '' };
}

/** 2段目（詳しく絞る）で効いている条件の数。担当者・依頼者は、1段目の用途に当たらないときだけ数える */
export function detailCount(s: ViewState): number {
  let n = 0;
  if (purposeOf(s) === '') n += (s.owners.length ? 1 : 0) + (s.requesters.length ? 1 : 0);
  for (const x of [s.statuses, s.priorities, s.categories, s.folders]) if (x.length) n++;
  if (s.q.trim()) n++;
  return n;
}

export const DEFAULT_STATE: ViewState = {
  view: 'board',
  owners: ['me'],
  requesters: [],
  statuses: [],
  priorities: [],
  categories: [],
  projects: [],
  folders: [],
  q: '',
  closed: false,
  calMode: 'month',
  date: '',
  dash: '',
  gBy: 'proj',
  gScale: 'm',
  task: null,
  who: '',
  late: false,
};

export const HASH_PREFIX = '#stock-tasks';

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

export function encodeState(s: ViewState): string {
  const p = new URLSearchParams();
  p.set('v', s.view);
  // 既定（自分）と区別するため、担当者は常に書く。空は「全員」
  p.set('o', s.owners.join(','));
  if (s.requesters.length) p.set('r', s.requesters.join(','));
  if (s.statuses.length) p.set('s', s.statuses.join(','));
  if (s.priorities.length) p.set('p', s.priorities.join(','));
  if (s.categories.length) p.set('c', s.categories.join(','));
  if (s.projects.length) p.set('j', s.projects.join(','));
  if (s.folders.length) p.set('f', s.folders.join(','));
  if (s.q) p.set('q', s.q);
  if (s.closed) p.set('x', '1');
  if (s.who) p.set('w', s.who);
  if (s.late) p.set('l', '1');
  if (s.view === 'cal') {
    p.set('m', s.calMode);
    if (s.date) p.set('d', s.date);
  }
  if (s.view === 'dash' && s.dash) p.set('a', s.dash);
  if (s.view === 'gantt') {
    if (s.gBy !== 'proj') p.set('g', s.gBy);
    if (s.gScale !== 'm') p.set('z', s.gScale);
    if (s.date) p.set('d', s.date);
  }
  if (s.task != null) p.set('t', String(s.task));
  return `${HASH_PREFIX}?${p.toString()}`;
}

/** ハッシュが Stock Tasks のものでなければ null。 */
export function decodeState(hash: string): ViewState | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const p = new URLSearchParams(hash.slice(HASH_PREFIX.length).replace(/^\?/, ''));
  const owners: (number | 'me')[] = p.has('o')
    ? list(p.get('o')).map((x) => (x === 'me' ? 'me' : Number(x))).filter((x) => x === 'me' || Number.isFinite(x))
    : DEFAULT_STATE.owners;
  const people = (v: string | null): (number | 'me')[] =>
    list(v).map((x) => (x === 'me' ? 'me' : Number(x))).filter((x) => x === 'me' || Number.isFinite(x));
  const t = Number(p.get('t'));
  return {
    view: p.get('v') === 'cal' ? 'cal' : p.get('v') === 'dash' ? 'dash' : p.get('v') === 'gantt' ? 'gantt' : 'board',
    gBy: p.get('g') === 'owner' ? 'owner' : 'proj',
    gScale: p.get('z') === 'w' ? 'w' : p.get('z') === 'q' ? 'q' : 'm',
    dash: /^(u:\d+|j:[A-Za-z0-9_.-]+)$/.test(p.get('a') ?? '') ? (p.get('a') as string) : '',
    owners,
    requesters: people(p.get('r')),
    statuses: list(p.get('s')),
    priorities: list(p.get('p')),
    categories: list(p.get('c')),
    projects: list(p.get('j')),
    folders: list(p.get('f')).map(Number).filter(Number.isFinite),
    q: p.get('q') ?? '',
    closed: p.get('x') === '1',
    calMode: p.get('m') === 'week' ? 'week' : 'month',
    date: /^\d{4}-\d{2}-\d{2}$/.test(p.get('d') ?? '') ? (p.get('d') as string) : '',
    task: p.has('t') && Number.isFinite(t) ? t : null,
    who: p.get('w') === 'got' ? 'got' : p.get('w') === 'gave' ? 'gave' : '',
    late: p.get('l') === '1',
  };
}

/** 保存用。開いているタスクと日付は保存しない。 */
export function filterOnly(s: ViewState): ViewState {
  return { ...s, task: null, date: '' };
}

/**
 * myDept: 自分の部署の id。担当者の「自分」で絞ると、自分の部署に割り当てたタスクも出す
 * （担当者が決まっていない部署宛てのタスクを、部署の人が自分の仕事として見られるように）。
 */
export function applyFilter(tasks: Task[], s: ViewState, myId: number, myDept?: number | null, today = ymd(new Date())): Task[] {
  const owners = s.owners.map((o) => (o === 'me' ? myId : o));
  const deptHit = (t: Task) => myDept != null && s.owners.includes('me') && t.meta.dept === myDept;
  const requesters = s.requesters.map((o) => (o === 'me' ? myId : o));
  const q = s.q.trim().toLowerCase();
  return tasks.filter((t) => {
    if (!s.closed && t.stockStatus === 'close') return false;
    if (owners.length) {
      const hit = owners.some((o) => (o === 0 ? t.ownerIds.length === 0 : t.ownerIds.includes(o))) || deptHit(t);
      if (!hit) return false;
    }
    if (requesters.length && !requesters.includes(t.requesterId ?? 0)) return false;
    if (s.who === 'got' && (t.requesterId == null || t.requesterId === myId)) return false;
    if (s.who === 'gave' && t.ownerIds.length > 0 && t.ownerIds.every((o) => o === myId)) return false;
    if (s.late && !(t.stockStatus === 'open' && t.deadline && t.deadline < today)) return false;
    if (s.statuses.length && !s.statuses.includes(t.status)) return false;
    if (s.priorities.length && !s.priorities.includes(t.meta.prio ?? '')) return false;
    if (s.categories.length && !(t.meta.cats ?? []).some((c) => s.categories.includes(c))) return false;
    if (s.projects.length && !s.projects.includes(t.project ?? NO_PROJECT)) return false;
    if (s.folders.length && !(t.groupId != null && s.folders.includes(t.groupId))) return false;
    if (q) {
      const hay = `${t.title}\n${t.note}\n${t.stockTitle ?? ''}\n${t.meta.src ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
