import { render } from 'preact';
import { alive } from './alive';
import { DEFAULT_STATE, HASH_PREFIX, decodeState, encodeState, type ViewState } from './model/filter';
import { resetNativeConfig, watchNativeModal } from './native';
import { POLL, shouldPoll } from './poll';
import * as api from './stock/api';
import { Store } from './store';
import { loadTeams, teamAllowed } from './teams';
import { App } from './ui/App';
import { CSS } from './ui/styles';

/**
 * Stock の画面（SPA）の上に、ヘッダーより下を覆う形でボード・カレンダーを出す。
 * 画面の状態は URL のハッシュ（#stock-tasks?...）に持つので、URL を渡せば同じ画面が開く。
 */
const HOST_ID = 'stock-tasks-host';
const BTN_ID = 'stock-tasks-open';
const LAST_KEY = 'stockTasks:lastHash';

let host: HTMLElement | null = null;
let store: Store | null = null;
let storeDomain = '';
let state: ViewState | null = null;
let initialized = false;

const rawDomain = () => location.pathname.match(/^\/teams\/([^/]+)/)?.[1] ?? '';
// オプションで許可したチーム以外では、チームが無いものとして何もしない
const teamDomain = () => (teamAllowed(rawDomain()) ? rawDomain() : '');

function ensureStore(): Store | null {
  const domain = teamDomain();
  if (!domain) return null;
  if (!store || storeDomain !== domain) {
    store = new Store(domain);
    storeDomain = domain;
    initialized = false;
  }
  return store;
}

function draw() {
  if (!host || !store || !state) return;
  render(
    <>
      <style>{CSS}</style>
      <App store={store} state={state} setState={setState} teamDomain={storeDomain} onClose={close} />
    </>,
    host.shadowRoot!,
  );
}

function setState(next: ViewState) {
  state = next;
  const hash = encodeState(next);
  // 絞り込みを変えるたびに履歴を増やさない
  history.replaceState(history.state, '', location.pathname + location.search + hash);
  localStorage.setItem(LAST_KEY, encodeState({ ...next, task: null, date: '' }));
  draw();
}

function open(next: ViewState) {
  const domain = teamDomain();
  if (!domain) return;
  state = next;
  const fresh = !host;
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);
  }
  ensureStore();
  if (!store) return;
  if (!initialized) {
    initialized = true;
    void store.init(next.closed);
  } else if (fresh) {
    // 閉じている間に Stock の画面で作成・修正されたタスクを取り込む
    void store.reload();
  }
  draw();
}

function close() {
  if (location.hash.startsWith(HASH_PREFIX)) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  unmount();
}

function unmount() {
  if (!host) return;
  // ボードで設定を変えたかもしれないので、標準の画面の欄は次回読み直す
  resetNativeConfig();
  render(null, host.shadowRoot!);
  host.remove();
  host = null;
  state = null;
}

/** URL と画面を合わせる。Stock 側の画面遷移でハッシュが消えたら閉じる。 */
function sync() {
  const next = decodeState(location.hash);
  if (next && teamDomain()) {
    if (!host || !state || encodeState(state) !== encodeState(next)) open(next);
  } else if (host) {
    unmount();
  }
}

function injectButton() {
  if (!teamDomain()) {
    document.getElementById(BTN_ID)?.remove();
    return;
  }
  if (document.getElementById(BTN_ID)) return;
  const area = document.querySelector('.dashboardHeader__btnsArea');
  if (!area) return;
  const btn = document.createElement('button');
  btn.id = BTN_ID;
  btn.type = 'button';
  btn.className = 'dashboardHeaderBtn';
  btn.title = 'タスクボード（ボード・カレンダー）';
  btn.innerHTML =
    '<span class="dashboardHeaderBtn__icon" style="display:flex;align-items:center;justify-content:center;height:25px">' +
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/></svg></span>' +
    '<span class="dashboardHeaderBtn__text">タスクボード</span>';
  btn.addEventListener('click', () => {
    // 開いているときは何もしない（一覧へ戻るのは Stock の「タスク一覧」などのボタン）
    if (host) return;
    const last = decodeState(localStorage.getItem(LAST_KEY) ?? '') ?? DEFAULT_STATE;
    // 戻るボタンで閉じられるよう、開くときだけ履歴に積む
    location.hash = encodeState(last);
    sync();
  });
  area.insertBefore(btn, area.firstChild?.nextSibling ?? null);
}

// ボードを開いたまま Stock のヘッダーのボタン（タスク一覧・メンバー管理・設定）を押したら、ボードを閉じて Stock の画面を見せる。
// メッセージは、ボードの上に一覧とチャット画面が重なって出るので閉じない
document.addEventListener(
  'click',
  (e) => {
    if (!host) return;
    const btn = (e.target as HTMLElement | null)?.closest?.('.dashboardHeader__btnsArea .dashboardHeaderBtn');
    if (!btn || btn.id === BTN_ID || btn.classList.contains('openChatGroupsModalBtn')) return;
    close();
  },
  true,
);

// 拡張を読み込み直したときに、古い画面とボタンを残さない
document.getElementById(HOST_ID)?.remove();
document.getElementById(BTN_ID)?.remove();

const onDom = () => {
  injectButton();
  if (!teamDomain()) return;
  watchNativeModal(async () => {
    const s = ensureStore();
    const team = teamDomain();
    if (!s || !team) throw new Error('no team');
    const config = await s.configOnly();
    return {
      config,
      teamDomain: team,
      chatGroups: () => s.chatGroups(),
      searchMessages: (q, page) => s.searchMessages(q, page),
      people: () => s.people(),
      fetchChat: (id) => api.fetchChat(id),
    };
  });
};
new MutationObserver(onDom).observe(document.documentElement, { childList: true, subtree: true });
injectButton();
// 別のタブや Stock のアプリで変えた分を、このタブに戻ったときに取り込む
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  lastActivity = Date.now();
  if (host && store && !store.snap.loading && !orphaned()) void store.reload();
});
// 開いたままでも、他の人が変えた分を定期的に取り込む（書き込み中・読み込み中・ドラッグ中は飛ばす）。
// 操作が無ければ間隔を延ばし、しばらく操作が無ければ止める（間隔は poll.ts）
let dragging = false;
document.addEventListener('dragstart', () => (dragging = true), true);
for (const ev of ['dragend', 'drop']) document.addEventListener(ev, () => (dragging = false), true);
let lastActivity = Date.now();
let lastTry = 0;
let polling = false;
/** 拡張が更新された後の古いスクリプトなら、読み込みをやめてページの読み込み直しを促す */
function orphaned(): boolean {
  if (alive()) return false;
  store?.markStale();
  return true;
}
async function poll() {
  if (polling || dragging || document.visibilityState !== 'visible' || !host || !store || orphaned()) return;
  const now = Date.now();
  // 失敗した読み込みも 1 回と数え、すぐには繰り返さない
  if (!shouldPoll(now, lastActivity, Math.max(store.loadedAt, lastTry))) return;
  polling = true;
  lastTry = now;
  try {
    await store.reload(undefined, true);
  } finally {
    polling = false;
  }
}
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
  document.addEventListener(
    ev,
    () => {
      const idle = Date.now() - lastActivity;
      lastActivity = Date.now();
      // 間隔を延ばしていた・止めていたときは、操作が戻った時点で取り込む
      if (idle >= POLL.idleAfter) void poll();
    },
    { capture: true, passive: true },
  );
}
setInterval(() => void poll(), 15_000);
window.addEventListener('hashchange', sync);
window.addEventListener('popstate', sync);
// SPA の pushState は content script から拾えないので、URL の変化を見張る
let lastHref = location.href;
setInterval(() => {
  if (location.href !== lastHref) {
    lastHref = location.href;
    sync();
  }
}, 400);
// 動かすチームの一覧を読み終えたら（変わったら）、ボタンと画面を合わせ直す
loadTeams(() => {
  injectButton();
  sync();
});
