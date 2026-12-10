import type { Department, Folder, Member, StockTask } from '../model/types';

/**
 * Stock の Web 画面と同じ内部 API を、ログイン中の本人として呼ぶ。
 * 認証情報は Stock の画面が localStorage に置いたものをその場で読むだけで、拡張側には保存しない。
 */
const WINDOW_ID = `stock-tasks-${Math.random().toString(36).slice(2)}`;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function base(): string {
  return location.hostname === 'stg.stock-app.jp'
    ? 'https://api-stg.stock-app.jp/api/v2'
    : 'https://api.stock-app.jp/api/v2';
}

/** 検索は重いので、Stock の画面と同じく検索用のサーバーに投げる */
function searchBase(): string {
  return location.hostname === 'stg.stock-app.jp'
    ? 'https://search-stg.stock-app.jp/api/v2'
    : 'https://search.stock-app.jp/api/v2';
}

function authHeaders(): Record<string, string> {
  const g = (k: string) => localStorage.getItem(k) ?? '';
  const h = { uid: g('uid'), client: g('client'), 'access-token': g('accessToken'), 'token-type': g('tokenType'), expiry: g('expiry') };
  if (!h.uid || !h.client || !h['access-token']) throw new ApiError(401, 'Stock にログインしていません。');
  return h;
}

export const myUid = () => localStorage.getItem('uid') ?? '';

type Query = Record<string, string | number | boolean | (string | number)[] | undefined>;

async function call<T>(method: string, path: string, opt: { query?: Query; body?: unknown; search?: boolean; keepalive?: boolean } = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(opt.query ?? {})) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => qs.append(`${k}[]`, String(x)));
    else qs.append(k, String(v));
  }
  const q = qs.toString();
  const res = await fetch(`${opt.search ? searchBase() : base()}${path}${q ? `?${q}` : ''}`, {
    method,
    // 画面を離れる間際の送信を、途中で切らせない
    ...(opt.keepalive ? { keepalive: true } : {}),
    headers: {
      ...authHeaders(),
      'Window-Id': WINDOW_ID,
      'Stock-Platform': 'web',
      ...(opt.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined,
  });
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j?.error ?? j?.message ?? j?.errors?.join?.(' ') ?? '';
    } catch {
      /* 本文なし */
    }
    throw new ApiError(res.status, `Stock の API がエラーを返しました（${res.status}）${detail ? `: ${detail}` : ''}`);
  }
  return (await res.json()) as T;
}

export async function findCompanyId(domain: string): Promise<number> {
  const r = await call<{ companies: { id: number; domain: string }[] }>('GET', '/companies.json');
  const c = r.companies.find((x) => x.domain === domain);
  if (!c) throw new ApiError(404, `チーム「${domain}」が見つかりません。`);
  return c.id;
}

export async function fetchMembers(companyId: number): Promise<{ members: Member[]; myId: number }> {
  const r = await call<{
    company: { joins: { user_id: number; department_id?: number | null; user?: { id: number; email?: string; name?: string; avatar_url?: string | null } }[] };
  }>('GET', `/companies/${companyId}.json`);
  const uid = myUid();
  let myId = 0;
  const members: Member[] = [];
  for (const j of r.company.joins ?? []) {
    if (!j.user) continue;
    if (j.user.email === uid) myId = j.user.id;
    members.push({ id: j.user.id, name: j.user.name ?? `#${j.user.id}`, avatarUrl: j.user.avatar_url ?? null, deptId: j.department_id ?? null });
  }
  members.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  return { members, myId };
}

/** チームの部署。Stock の設定画面の並び順で返す。 */
export async function fetchDepartments(companyId: number): Promise<Department[]> {
  const r = await call<{ departments: { id: number; name: string; index?: number }[] }>('GET', `/companies/${companyId}/departments.json`);
  return [...(r.departments ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((d) => ({ id: d.id, name: d.name }));
}

export async function fetchFolders(companyId: number): Promise<Folder[]> {
  const out: Folder[] = [];
  for (let page = 1; page <= 100; page++) {
    const r = await call<{ groups: { id: number; name: string; archived_at?: string | null }[]; has_next_page: boolean }>(
      'GET',
      `/companies/${companyId}/groups/groups_by_page.json`,
      { query: { page } },
    );
    for (const g of r.groups ?? []) if (!g.archived_at) out.push({ id: g.id, name: g.name });
    if (!r.has_next_page) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
}

/**
 * 一覧 API は offset が無く「先頭から 50 + 50×more_count 件」を返す。
 * 上限いっぱい返ってきたら枠を倍にして取り直し、max 件で打ち切る。
 */
/**
 * 一覧の API は「先頭から 50+50×more_count 件」しか返せない（途中から読めない）。
 * 足りなければ枠を広げて先頭から取り直すので、前回の件数（hint）が分かっていれば、
 * それより少し広い枠で始めて 1 回で取り切る。
 */
export function firstMore(max: number, hint?: number): number {
  const top = Math.ceil(max / 50) - 1;
  if (hint === undefined) return Math.min(9, top);
  // 前回から少し増えていても 1 回で収まるよう、1割か 100 件の多い方を足す
  const want = hint + Math.max(100, Math.ceil(hint / 10));
  return Math.min(top, Math.max(0, Math.ceil(want / 50) - 1));
}

export async function fetchTasks(
  companyId: number,
  status: 'open' | 'close',
  max: number,
  extra: Query = {},
  hint?: number,
): Promise<{ tasks: StockTask[]; truncated: boolean }> {
  let more = firstMore(max, hint);
  for (;;) {
    const limit = 50 + 50 * more;
    const r = await call<{ tasks: StockTask[] }>('GET', `/companies/${companyId}/tasks.json`, {
      query: { search_type: 'all', status: [status], more_count: more, ...extra },
    });
    const tasks = r.tasks ?? [];
    if (tasks.length < limit) return { tasks, truncated: false };
    if (limit >= max) return { tasks, truncated: true };
    more = Math.min(Math.ceil(max / 50) - 1, more * 2 + 1);
  }
}

export async function fetchTask(id: number): Promise<StockTask> {
  return (await call<{ task: StockTask }>('GET', `/tasks/${id}.json`)).task;
}

export interface TaskWrite {
  title?: string;
  comment?: string;
  deadline?: string | null;
  status?: 'open' | 'close';
  owners?: { id: number }[];
  requester_id?: number;
  /** 紐づけるノート（付け替え）。外すことはできない。ノートのフォルダに居ない担当者・依頼者は、Stock 側で外れる */
  to_stock_id?: number;
}

/**
 * deadline_time_zone は必ず今の値を送り返す（省くとサーバーが本人のタイムゾーンで上書きする）。
 * 備考だけの更新なら、Stock 側の通知・未読・チャット投稿は起きない。
 */
export async function updateTask(current: StockTask, w: TaskWrite): Promise<StockTask> {
  const body: Record<string, unknown> = { ...w };
  const tz = current.deadline_time_zone;
  if (tz) body.deadline_time_zone = tz;
  return (await call<{ task: StockTask }>('PUT', `/tasks/${current.id}.json`, { body })).task;
}

export async function createTask(
  companyId: number,
  w: Required<Pick<TaskWrite, 'title' | 'comment' | 'status'>> & {
    deadline: string | null;
    owners: { id: number }[];
    requester_id: number;
    stock_id?: number;
  },
): Promise<StockTask | null> {
  const r = await call<{ task?: StockTask }>('POST', `/companies/${companyId}/tasks.json`, { body: w });
  return r?.task ?? null;
}

export interface NoteHit { id: number; groupId: number; title: string; updatedAt: string }
export interface MessageHit { id: number; chatGroupId: number; groupName: string; userId: number; text: string; createdAt: string }

/** ノートを題名で探す（アーカイブ済みは除く）。先頭 20 件 */
export async function searchNotes(companyId: number, words: string[]): Promise<NoteHit[]> {
  const r = await call<{ stocks: { id: number; group_id: number; title: string; updated_at: string }[] }>(
    'GET', `/companies/${companyId}/stocks/search.json`,
    { search: true, query: { q: words, with_group_data: 0, page_index: 0, type: 'title', is_archived: 'active' } },
  );
  return (r.stocks ?? []).map((s) => ({ id: s.id, groupId: s.group_id, title: s.title || '（無題）', updatedAt: s.updated_at }));
}

export interface ChatGroupHit { id: number; name: string; userIds: number[]; updatedAt: string | null }

/**
 * 自分が入っているメッセージグループ（ノートに付いていないもの）の一覧。Stock のメッセージ一覧と同じ API を、1 回だけ呼ぶ。
 * 名前を付けていないグループは name が空（呼ぶ側で、メンバーの名前から呼び名を作る）。
 */
export async function fetchChatGroups(companyId: number): Promise<ChatGroupHit[]> {
  const r = await call<{ chat_groups: { id: number; name: string | null; stock_id: number | null; last_updated_at: string | null; users?: { id: number }[] }[] }>(
    'GET', `/companies/${companyId}/chat_groups/my_chat_groups.json`, { query: { contents_type: 'direct', load_all: 1 } },
  );
  return (r.chat_groups ?? [])
    .filter((g) => !g.stock_id)
    .map((g) => ({ id: g.id, name: g.name ?? '', userIds: (g.users ?? []).map((u) => u.id), updatedAt: g.last_updated_at }));
}

/**
 * メッセージを本文で探す。ノートに付いていないメッセージ（グループメッセージ・DM）だけを返す。
 * page は 0 が直近1か月、1 がその前の1か月…（Stock の検索の区切り）。
 */
export async function searchMessages(companyId: number, word: string, page: number): Promise<MessageHit[]> {
  const r = await call<{
    chats: {
      id: number; user_id: number; chat_group_id: number; message: string; created_at: string; task_id: number | null;
      chat_group_name?: string | null; chat_group?: { stock_id: number | null; name?: string | null } | null;
    }[];
  }>('GET', `/companies/${companyId}/chats/search_with_period.json`, { search: true, query: { search_word: word, page_index: page } });
  return (r.chats ?? [])
    .filter((c) => !c.chat_group?.stock_id && !c.task_id)
    .map((c) => ({
      id: c.id, chatGroupId: c.chat_group_id, groupName: c.chat_group?.name || c.chat_group_name || 'メッセージ',
      userId: c.user_id, text: c.message ?? '', createdAt: c.created_at,
    }));
}

/** メッセージ 1 件（タスク化したメッセージを、タスクのメッセージ欄に入れるため） */
export async function fetchChat(id: number): Promise<{ id: number; chatGroupId: number; text: string }> {
  const r = await call<{ chat: { id: number; chat_group_id: number; message: string | null } }>('GET', `/chats/${id}.json`);
  return { id: r.chat.id, chatGroupId: r.chat.chat_group_id, text: (r.chat.message ?? '').replace(/@[^:\n\r]+:/g, '').replace(/\s+/g, ' ').trim() };
}

const noteGroups = new Map<number, number>();

/**
 * ノートのメッセージに、本人の発言として投稿する。ノートのメッセージグループは、無ければ Stock 側で作られる。
 * sent_id は、Stock の画面と同じ「送信済みかどうかの確認用」の印。
 * mentionIds を渡すと、未読と通知はその人たちだけに付く（Stock の画面でメンションしたときと同じ）。
 * 空のまま送るとノートの全員に届くので、空なら送らない。
 */
export async function postToNote(stockId: number, message: string, mentionIds: number[]): Promise<void> {
  if (!mentionIds.length) return;
  await postToChat(await noteGroup(stockId), message, mentionIds);
}

async function noteGroup(stockId: number): Promise<number> {
  let group = noteGroups.get(stockId);
  if (!group) {
    const r = await call<{ chat_group?: { id: number }; chatGroup?: { id: number } }>('POST', `/stocks/${stockId}/chat_groups.json`, { body: {}, keepalive: true });
    group = r.chat_group?.id ?? r.chatGroup?.id;
    if (!group) throw new ApiError(500, 'ノートのメッセージグループを取得できませんでした。');
    noteGroups.set(stockId, group);
  }
  return group;
}

/**
 * メッセージグループに、本人の発言として投稿する。replyId があれば、そのメッセージへの返信にする。
 * mentionIds が空なら送らない（空のまま送ると、グループの全員に届く）。
 */
export async function postToChat(groupId: number, message: string, mentionIds: number[], replyId?: number): Promise<void> {
  if (!mentionIds.length) return;
  const sent = `stock-tasks-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const body = { message, sent_id: sent, mentioned_user_ids: mentionIds, ...(replyId ? { reply_chat_id: replyId } : {}) };
  await call<unknown>('POST', `/chat_groups/${groupId}/chats.json`, { body, keepalive: true });
}
