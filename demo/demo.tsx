/**
 * README の画面イメージ用のデモ。Stock には一切つながず、架空の会社（工務店）のデータを返す偽のサーバーで拡張の画面をそのまま動かす。
 *   npx vite demo --port 5199   →  http://localhost:5199/#stock-tasks?v=board&o=
 * ?shot=settings-all / settings-p1 / new を付けると、その画面を開いた状態にする（画像を撮るため）。
 */
import { render } from 'preact';
import { DEFAULT_STATE, decodeState, encodeState, type ViewState } from '../src/model/filter';
import { addDays, periodEnd, ymd } from '../src/model/dates';
import { joinComment } from '../src/model/meta';
import { DEFAULT_CONFIG, type Config, type StockTask, type TaskMeta } from '../src/model/types';
import { CONFIG_TITLE, Store, globalJson, projectJson, projectTitle } from '../src/store';
import { App } from '../src/ui/App';
import { CSS } from '../src/ui/styles';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** 「今週中」「今月中」の期限日（n 日後を含む週の金曜・月の末日） */
const dueAt = (p: 'w' | 'm', n: number) => ymd(periodEnd(p, addDays(new Date(), n)));
const at = (n: number) => `${day(n)}T10:00:00+09:00`;

const departments = [
  { id: 1, company_id: 1, name: '営業部', index: 0 },
  { id: 2, company_id: 1, name: '設計部', index: 1 },
  { id: 3, company_id: 1, name: '工事部', index: 2 },
  { id: 4, company_id: 1, name: '総務部', index: 3 },
  { id: 5, company_id: 1, name: 'アルバイト', index: 4 },
];
const people: [number, string, number | null][] = [
  [101, '青山 みどり', 1], [102, '石川 大地', 1], [103, '上野 さくら', 2], [104, '遠藤 航', 2], [105, '大野 健', 3],
  [106, '川村 陽子', 3], [107, '木下 修', 3], [108, '久保 真由', 4], [109, '小松 蓮', 5], [110, '坂本 葵', 5], [111, '代表 港 一郎', null],
];
const ME = 103;

const config: Config = {
  ...DEFAULT_CONFIG,
  projects: [
    { id: 'p1', name: '山田様邸 新築工事', color: '#4488c5' },
    { id: 'p2', name: 'さくらベーカリー 店舗改装', color: '#ed8077' },
    { id: 'p3', name: '秋の住宅フェア', color: '#5eb5a6' },
  ],
  schemes: {},
};
const site = {
  statuses: [
    { id: 'open', name: '未着手', color: '#ed8077', closed: false },
    { id: 'doing', name: '進行中', color: '#4488c5', closed: false },
    { id: 'wait', name: 'お客様の確認待ち', color: '#f28b3c', closed: false },
    { id: 'closed', name: '完了', color: '#b0be3c', closed: true },
  ],
  priorities: DEFAULT_CONFIG.base.priorities,
  categories: [
    { id: 'est', name: '見積', color: '#886aea' },
    { id: 'order', name: '発注', color: '#f28b3c' },
    { id: 'site', name: '現場', color: '#11c1f3' },
    { id: 'doc', name: '書類', color: '#5eb5a6' },
  ],
};
config.schemes.p1 = { ...site, depts: [2, 3, 1] };
config.schemes.p2 = { ...site, depts: [2, 3, 1] };
config.schemes.p3 = { ...DEFAULT_CONFIG.base, categories: [], depts: [1, 4] };

let seq = 5000;
const tasks: StockTask[] = [];
function add(title: string, o: { owner?: number; owners?: number[]; dl?: number | string | null; st?: string; closedAgo?: number; created?: number; updated?: number; note?: string; meta?: TaskMeta; stock?: { id: number; group_id: number; title: string } }): number {
  const id = ++seq;
  const closed = o.closedAgo != null;
  tasks.push({
    id, company_id: 1, stock_id: o.stock?.id ?? null, title,
    comment: joinComment(o.note ?? '', { status: closed ? 'closed' : o.st, ...o.meta }),
    status: closed ? 'close' : 'open',
    deadline: o.dl == null ? null : typeof o.dl === 'string' ? o.dl : day(o.dl), deadline_time: null, deadline_time_zone: 'Asia/Tokyo',
    // 3 件に 1 件は、ほかの人からの依頼にする
    requester_id: id % 3 === 0 ? 105 : id % 3 === 1 ? 101 : ME, owners: (o.owners ?? (o.owner ? [o.owner] : [])).map((id) => ({ id })), is_stared: false,
    closed_at: closed ? at(-o.closedAgo!) : null, created_at: at(-(o.created ?? 10)), updated_at: at(-(o.updated ?? 1)),
    stock: o.stock ?? null,
  });
  return id;
}
const note1 = { id: 9001, group_id: 71, title: '山田様邸 打ち合わせ記録（第3回）' };
const note2 = { id: 9002, group_id: 72, title: 'さくらベーカリー 改装プラン' };

// 山田様邸
const parent = add('キッチンの仕様を決める', {
  owner: 103, dl: 6, st: 'doing', created: 12, stock: note1,
  meta: { proj: 'p1', prio: 'high', cats: ['doc'], start: day(-3), est: 6, act: 2.5 },
  note: '## 決めること\n- 天板の素材（人工大理石 / ステンレス）\n- 食洗機を **入れるか**\n- 吊り戸棚の高さ\n\n| 項目 | 候補 | 差額 |\n|---|---|---|\n| 天板 | ステンレス | +8万円 |\n| 食洗機 | 深型 | +12万円 |\n\n山田様には 12/11 の打ち合わせで確認します。',
});
add('ショールームの見学を予約する', { owner: 101, dl: 2, st: 'doing', created: 5, meta: { proj: 'p1', parent, prio: 'mid', est: 1 } });
add('キッチンの見積を 2 社から取る', { owner: 103, dl: 4, st: 'open', created: 5, meta: { proj: 'p1', parent, cats: ['est'], est: 2 } });
add('食洗機の型番を確認する', { owner: 104, closedAgo: 1, created: 6, meta: { proj: 'p1', parent, est: 0.5, act: 0.5 } });
add('基礎工事の完了検査に立ち会う', { owner: 105, dl: 1, st: 'open', created: 8, meta: { proj: 'p1', prio: 'high', cats: ['site'], est: 3 } });
add('上棟式の日程を山田様と調整する', { owner: 101, dl: -2, st: 'wait', created: 15, updated: 4, meta: { proj: 'p1', prio: 'high', chat: 301, chatMsg: 4401, chatText: '上棟式ですが、12/20 か 12/21 でご都合いかがでしょうか' } });
add('サッシを発注する', { owner: 106, dl: dueAt('w', 0), st: 'open', created: 4, meta: { proj: 'p1', cats: ['order'], est: 1, due: 'w' } });
add('構造図の修正（2 階の窓の位置）', { owners: [104, 103], dl: 9, st: 'doing', created: 7, stock: note1, meta: { proj: 'p1', cats: ['doc'], start: day(0), est: 8, act: 3 } });
add('地鎮祭の写真をお客様に送る', { owner: 109, dl: -6, st: 'open', created: 30, updated: 22, meta: { proj: 'p1', prio: 'low' } });
add('電気配線の打ち合わせ', { owner: 107, dl: 13, st: 'open', created: 3, meta: { proj: 'p1', cats: ['site'], start: day(13), est: 2 } });
add('外壁の色を決める', { owner: 103, dl: dueAt('m', 0), st: 'open', created: 3, meta: { proj: 'p1', start: day(4), due: 'm' } });
add('上棟の準備（足場・クレーンの手配）', { owner: 105, dl: 18, st: 'open', created: 3, meta: { proj: 'p1', cats: ['site'], start: day(10), est: 12 } });
add('確認申請の書類を提出する', { owner: 103, closedAgo: 3, created: 20, meta: { proj: 'p1', cats: ['doc'], est: 4, act: 5 } });
add('地盤調査の報告書を受け取る', { owner: 105, closedAgo: 9, created: 25, meta: { proj: 'p1', cats: ['doc'] } });
add('資金計画書を作り直す', { owner: 102, closedAgo: 16, created: 30, meta: { proj: 'p1', cats: ['est'] } });
// さくらベーカリー
add('厨房機器のレイアウト図を描く', { owner: 103, dl: 5, st: 'doing', created: 9, stock: note2, meta: { proj: 'p2', prio: 'high', cats: ['doc'], start: day(-1), est: 10, act: 4 } });
add('看板のデザイン案をお見せする', { owner: 104, dl: 0, st: 'wait', created: 11, meta: { proj: 'p2', prio: 'mid' } });
add('床材のサンプルを取り寄せる', { owner: 106, dl: -1, st: 'open', created: 10, updated: 6, meta: { proj: 'p2', cats: ['order'], start: day(-8) } });
add('保健所へ事前相談に行く', { owner: 102, dl: dueAt('w', 7), st: 'open', created: 2, meta: { proj: 'p2', cats: ['doc'], est: 3, due: 'w' } });
add('解体工事の見積をまとめる', { owner: 105, dl: 7, st: 'doing', created: 6, meta: { proj: 'p2', cats: ['est'], start: day(2), est: 4, act: 1 } });
add('解体工事', { owner: 105, dl: 24, st: 'open', created: 6, meta: { proj: 'p2', cats: ['site'], start: day(12), est: 40 } });
add('仮店舗の案内チラシを作る', { owner: 110, dl: null, st: 'open', created: 18, updated: 18, meta: { proj: 'p2', prio: 'low' } });
add('現地の採寸', { owner: 107, closedAgo: 5, created: 14, meta: { proj: 'p2', cats: ['site'], est: 3, act: 3 } });
add('改装プランの初回提案', { owner: 103, closedAgo: 11, created: 28, stock: note2, meta: { proj: 'p2' } });
// 秋の住宅フェア
add('会場のブースを申し込む', { owner: 101, dl: 3, st: 'doing', created: 6, meta: { proj: 'p3', prio: 'high', est: 1 } });
add('配布パンフレットを 500 部刷る', { owner: 108, dl: 10, st: 'open', created: 4, meta: { proj: 'p3', start: day(5), est: 2 } });
add('当日の受付当番を決める', { owner: 108, dl: 12, st: 'open', created: 3, meta: { proj: 'p3' } });
add('模型を倉庫から出して点検する', { owner: 109, dl: 11, st: 'open', created: 2, meta: { proj: 'p3', prio: 'low' } });
add('去年の来場者アンケートを集計する', { owner: 102, closedAgo: 2, created: 12, meta: { proj: 'p3', est: 3, act: 2 } });
// プロジェクトなし
add('CAD のライセンスを更新する', { dl: 8, st: 'open', created: 4, meta: { dept: 2 } });
add('設計部の図面テンプレートを見直す', { dl: 15, st: 'open', created: 2, meta: { dept: 2, prio: 'low' } });
add('社用車の車検を予約する', { owner: 108, dl: 14, st: 'open', created: 5 });
add('年末のごあいさつ状の宛名を確認する', { owner: 103, dl: 2, st: 'open', created: 7, meta: { prio: 'mid' } });
add('安全講習の受講者名簿を出す', { owner: 105, dl: -4, st: 'doing', created: 20, updated: 16 });
add('請求書の発行（11 月分）', { owner: 108, closedAgo: 4, created: 9 });
add('事務所の蛍光灯を交換する', { closedAgo: 8, owner: 109, created: 15 });
// 設定用のタスク
const cfgTask = (title: string, comment: string) =>
  tasks.push({ id: ++seq, company_id: 1, stock_id: null, title, comment, status: 'close', deadline: null, deadline_time: null, requester_id: ME, owners: [], is_stared: false, closed_at: at(-40), created_at: at(-40), updated_at: at(-40) });
cfgTask(CONFIG_TITLE, globalJson(config));
for (const p of config.projects) cfgTask(projectTitle(p.name), projectJson(config, p.id));

// ── 偽のサーバー ──
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  const path = url.pathname.replace('/api/v2', '');
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  let m: RegExpMatchArray | null;
  if (path === '/companies.json') return json({ companies: [{ id: 1, domain: 'demo' }] });
  if (path === '/companies/1.json')
    return json({ company: { joins: people.map(([id, name, dept]) => ({ user_id: id, department_id: dept, user: { id, name, email: id === ME ? 'me@example.com' : `u${id}@example.com`, avatar_url: null } })) } });
  if (path === '/companies/1/departments.json') return json({ departments });
  if (path === '/companies/1/groups/groups_by_page.json')
    return json({ groups: [{ id: 71, name: '01_山田様邸' }, { id: 72, name: '02_さくらベーカリー' }, { id: 73, name: '90_社内連絡' }], has_next_page: false });
  if (path === '/companies/1/tasks.json' && method === 'GET') {
    const st = url.searchParams.getAll('status[]');
    const q = url.searchParams.get('q') ?? '';
    return json({ tasks: tasks.filter((t) => st.includes(t.status) && (!q || t.title.includes(q))) });
  }
  if (path === '/companies/1/tasks.json' && method === 'POST') {
    tasks.push({ id: ++seq, company_id: 1, stock_id: body.stock_id ?? null, title: body.title, comment: body.comment, status: body.status, deadline: body.deadline, deadline_time: null, requester_id: body.requester_id ?? ME, owners: body.owners ?? [], is_stared: false, closed_at: body.status === 'close' ? at(0) : null, created_at: at(0), updated_at: at(0) });
    return json({});
  }
  if ((m = path.match(/^\/tasks\/(\d+)\.json$/))) {
    const t = tasks.find((x) => x.id === Number(m![1]));
    if (!t) return json({ error: 'not found' }, 404);
    if (method === 'PUT') {
      const { to_stock_id, ...rest } = body;
      Object.assign(t, rest, { updated_at: at(0) });
      if (body.status) t.closed_at = body.status === 'close' ? at(0) : null;
      if (to_stock_id) {
        t.stock_id = to_stock_id;
        t.stock = [note1, note2].find((n) => n.id === to_stock_id) ?? { id: to_stock_id, group_id: 71, title: 'ノート' };
      }
    }
    return json({ task: t });
  }
  // ノートのメッセージへの投稿。確かめ用に、投稿された文面を window.__posts に残す
  if (/^\/stocks\/\d+\/chat_groups\.json$/.test(path)) return json({ chat_group: { id: 900 + (Number(path.split('/')[2]) % 100) } });
  if (/^\/chat_groups\/\d+\/chats\.json$/.test(path) && method === 'POST') {
    const w = window as unknown as { __posts?: { group: number; message: string }[] };
    (w.__posts ??= []).push({ group: Number(path.split('/')[2]), message: body.message });
    return json({ chat: { id: Date.now() } });
  }
  if (path.endsWith('/stocks/search.json'))
    return json({ stocks: [note1, note2, { id: 9003, group_id: 71, title: '山田様邸 仕様書' }].map((n) => ({ ...n, updated_at: at(-2) })) });
  if (path.endsWith('/chat_groups/my_chat_groups.json'))
    return json({ chat_groups: [
      { id: 301, name: '山田様邸 現場連絡', stock_id: null, last_updated_at: at(-1), users: [{ id: 101 }, { id: 105 }] },
      { id: 302, name: 'さくらベーカリー 打ち合わせ', stock_id: null, last_updated_at: at(-3), users: [{ id: 103 }, { id: 104 }] },
      { id: 303, name: null, stock_id: null, last_updated_at: at(-5), users: [{ id: 101 }, { id: 103 }] },
    ] });
  if (path.endsWith('/chats/search_with_period.json'))
    return json({
      chats: url.searchParams.get('page_index') === '0' ? [
        { id: 4401, user_id: 101, chat_group_id: 301, message: '上棟式ですが、12/20 か 12/21 でご都合いかがでしょうか', created_at: at(-4), task_id: null, chat_group: { stock_id: null, name: '山田様邸 現場連絡' } },
        { id: 4402, user_id: 105, chat_group_id: 301, message: '基礎の配筋検査、問題なく終わりました。写真を上げます', created_at: at(-6), task_id: null, chat_group: { stock_id: null, name: '山田様邸 現場連絡' } },
      ] : [],
    });
  return json({ error: `demo: ${method} ${path}` }, 404);
};

// Stock の画面と Chrome の代わり
localStorage.setItem('uid', 'me@example.com');
localStorage.setItem('client', 'demo');
localStorage.setItem('accessToken', 'demo');
localStorage.setItem('stock-tasks:note-md', '1');
const mem: Record<string, unknown> = { 'savedFilters:demo': [{ name: '今週が期限の自分のタスク', hash: '#stock-tasks?v=board&o=me' }] };
(window as unknown as { chrome: unknown }).chrome = {
  runtime: { id: 'demo' },
  storage: { sync: { get: async (k: string) => ({ [k]: mem[k] }), set: async (o: Record<string, unknown>) => void Object.assign(mem, o) }, onChanged: { addListener: () => {} } },
};

const host = document.createElement('div');
host.id = 'stock-tasks-host';
host.attachShadow({ mode: 'open' });
document.body.appendChild(host);
const store = new Store('demo');
let state: ViewState = decodeState(location.hash) ?? { ...DEFAULT_STATE, owners: [] };
const setState = (next: ViewState) => {
  state = next;
  history.replaceState(null, '', location.pathname + location.search + encodeState(next));
  draw();
};
function draw() {
  render(<><style>{CSS}</style><App store={store} state={state} setState={setState} teamDomain="demo" onClose={() => {}} /></>, host.shadowRoot!);
}
draw();

const shot = new URLSearchParams(location.search).get('shot') ?? '';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = host.shadowRoot!;
const click = (text: string, sel = 'button') => [...root.querySelectorAll<HTMLElement>(sel)].find((b) => b.textContent?.trim().includes(text))?.click();
void store.init(state.closed || state.view === 'dash').then(async () => {
  await wait(100);
  if (shot === 'task') setState({ ...state, task: parent });
  if (shot === 'new') click('タスクの追加');
  if (shot === 'due') { click('サッシを発注する', '.card, .card *'); }
  if (shot.startsWith('settings')) {
    click('設定');
    await wait(100);
    if (shot === 'settings-p1') {
      click('山田様邸', '.setnav button');
      await wait(100);
      root.querySelector('.set h3:last-of-type')?.scrollIntoView();
      [...root.querySelectorAll('.set h3')].pop()?.scrollIntoView({ block: 'center' });
    }
  }
  await wait(200);
  document.title = 'ready';
});
