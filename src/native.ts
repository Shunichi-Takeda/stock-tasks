import { joinComment, resolveProject, resolveStatus, splitComment } from './model/meta';
import { addDays, ymd } from './model/dates';
import { defaultPrio, schemeOf } from './model/scheme';
import type { Config, TaskMeta } from './model/types';
import { renderMessageRow, type MessageCtx } from './ui/NativeMessage';

/** 差し込みに要るもの（設定と、メッセージを探すための窓口） */
export interface NativeCtx extends MessageCtx {
  config: Config;
}

/**
 * Stock 標準のタスク作成・編集ダイアログ（.taskModal）に、拡張項目の欄を差し込む。
 *
 * - 備考の末尾の [st:{...}] の行は、開いている間は備考欄から外し、欄の値として見せる
 * - 「保存」が押されたら、その瞬間に行を備考へ戻してから、標準の保存処理に渡す
 *   （拡張からは API を呼ばない。保存するのは Stock の画面自身）
 */
const MARK = 'stTasksAttached';

// 最後に押したメッセージ（メッセージの「タスク化」から新規タスク作成が開いたとき、そのメッセージを欄に入れる）。
// Stock の画面は、元のメッセージをタスクの画面に見せないので、押した所から拾う
let lastChat: { id: number; at: number } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const li = (e.target as Element | null)?.closest?.('li[data-chat-id]') as HTMLElement | null;
      const id = Number(li?.dataset.chatId);
      if (id > 0) lastChat = { id, at: Date.now() };
    },
    true,
  );
}

// 期限の行に差し込む「開始日・予定工数」。Stock の期限の欄の見た目（灰色の見出し・日付の文字・青いリンク）に寄せる
const DATES_CSS = `
:host { display: block; }
.row { position: relative; display: flex; align-items: center; height: 24px; font-size: 15px; color: #212529; }
label { color: #777; padding: 0 10px 0 5px; font-size: 15px; line-height: 24px; white-space: nowrap; }
.val { cursor: pointer; line-height: 22.5px; white-space: nowrap; }
.val.empty { color: #999; }
.vw { position: relative; display: inline-block; }
.vw:hover .val { text-decoration: underline; }
/* 透明な日付の欄を文字に重ね、カレンダーのボタンを欄いっぱいに広げる（どこを押してもカレンダーが開く） */
.pick { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; border: 0; padding: 0; margin: 0; cursor: pointer; }
.pick::-webkit-calendar-picker-indicator { position: absolute; inset: 0; width: auto; height: auto; margin: 0; padding: 0; cursor: pointer; }
input#h { border: 1px solid #ccc; border-radius: 4px; padding: 3px 6px; font: inherit; font-size: 14px; color: #333; background: #fff; box-sizing: border-box; width: 80px; }
.u { color: #777; margin-left: 4px; }
.to { color: #777; margin: 0 16px 0 12px; }
.quick { display: flex; align-items: center; height: 18px; font-size: 12px; }
.quick a { color: #387ef5; cursor: pointer; text-decoration: none; margin-right: 10px; }
.quick a:hover { text-decoration: underline; }
.quick a.none { color: #777; margin-left: 15px; }
`;

// 期限の行（Stock の欄）を、拡張の欄と一緒に並べ直す。
//   開始日：26/12/10 (木) 〜   期限：26/12/10 (木) 時間指定なし ▾
//   今日 明日 1週間後 設定しない  今日 明日 1週間後 設定しない
//   予定工数：[   ] h                          繰り返さない ▾
// Stock の要素は動かさず（React が持つため）、grid の置き場所だけを変える
const DEADLINE_LAYOUT_CSS = `
.taskModal__item[data-st-dl] { display: grid !important; grid-template-columns: auto auto auto auto 1fr; row-gap: 5px; align-items: center; }
.taskModal__item[data-st-dl] > .taskModal__deadlineBox { display: contents !important; }
.taskModal__item[data-st-dl] > .st-start { grid-column: 1; grid-row: 1; }
.taskModal__item[data-st-dl] > .st-startq { grid-column: 1; grid-row: 2; }
.taskModal__item[data-st-dl] .taskModal__deadlineBox__lbl { grid-column: 2; grid-row: 1; }
.taskModal__item[data-st-dl] .react-datepicker-wrapper { grid-column: 3; grid-row: 1; }
.taskModal__item[data-st-dl] .taskModal__deadlineBox__deadlineTime { grid-column: 4; grid-row: 1; }
.taskModal__item[data-st-dl] .taskModal__deadlineBox__spacer { display: none; }
.taskModal__item[data-st-dl] > .taskModal__deadlineShortCutBox { grid-column: 2 / 6; grid-row: 2; margin-top: 0 !important; }
.taskModal__item[data-st-dl] > .st-est { grid-column: 1 / 5; grid-row: 3; margin-top: 10px; }
.taskModal__item[data-st-dl] .taskModal__deadlineBox__repeatType { grid-column: 5; grid-row: 3; justify-self: end; margin-top: 10px; }
`;

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
/** Stock の期限と同じ書き方（26/12/10 (木)） */
function shortDate(s: string): string {
  const [y, m, d] = s.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(y).slice(2)}/${pad(m)}/${pad(d)} (${WEEK[new Date(y, m - 1, d).getDay()]})`;
}

const PANEL_CSS = `
:host { display: block; margin: 0 0 12px; }
.grid { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 6px 10px; align-items: center; font-size: 13px; color: #555; }
label { color: #777; white-space: nowrap; }
select, input { width: 100%; min-width: 0; border: 1px solid #ccc; border-radius: 4px; padding: 3px 6px; font: inherit; color: #333; background: #fff; box-sizing: border-box; }
.cats { grid-column: 2 / 5; display: flex; flex-wrap: wrap; gap: 2px 12px; }
.cats label { color: #555; display: inline-flex; align-items: center; gap: 4px; }
.cats input { width: auto; }
.head { grid-column: 1 / 5; font-size: 11px; color: #999; border-top: 1px dashed #ddd; padding-top: 8px; }
`;

function setReactValue(el: HTMLTextAreaElement, value: string) {
  // React が管理している欄なので、値を入れたうえで input イベントを出して状態に反映させる
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function attach(modal: HTMLElement, ctx: NativeCtx) {
  const config = ctx.config;
  const form = modal.querySelector('form');
  const textarea = modal.querySelector<HTMLTextAreaElement>('.taskModal__comment');
  const item = textarea?.closest('.taskModal__item');
  if (!form || !textarea || !item) return false;

  let meta: TaskMeta = {};
  let submitting = false;
  let passing = false;

  const radios = () => [...modal.querySelectorAll<HTMLInputElement>('input[name="taskStatusType"]')];
  // 編集のときだけ「未完了／完了」の選択がある。1つ目が未完了
  const nativeStatus = (): 'open' | 'close' => (radios()[1]?.checked ? 'close' : 'open');
  const isEdit = () => radios().length === 2;

  const f = config.fields;
  // 新しいタスクの開始日は、ボードの「タスクの追加」と同じく今日を入れておく（要らなければ消せる）。
  // 編集の画面を取り違えて既存のタスクに書かないよう、見出しが「新規タスク作成」のときだけ入れる
  if (!isEdit() && (modal.textContent ?? '').slice(0, 200).includes('新規タスク作成')) {
    if (f.start) meta.start = ymd(new Date());
    // 優先度も、ボードの「タスクの追加」と同じく「中」を入れておく
    if (f.prio && !meta.prio) meta.prio = defaultPrio(schemeOf(config, resolveProject(meta, config))) || undefined;
  }
  const host = document.createElement('div');
  host.className = 'taskModal__item';
  const root = host.attachShadow({ mode: 'open' });
  const esc = (t: string) => t.replace(/[<>&"]/g, '');
  const opt = (v: string, t: string) => `<option value="${v}">${esc(t)}</option>`;
  const hide = (on: boolean) => (on ? '' : ' style="display:none"');
  root.innerHTML = `<style>${PANEL_CSS}</style>
    <div class="grid">
      <div class="head">Stock Tasks の項目（保存ボタンで一緒に保存されます）</div>
      ${config.projects.length ? `<label>プロジェクト</label><select id="j" style="grid-column: 2 / 5">${opt('', '（なし）')}${config.projects.map((x) => opt(x.id, x.name)).join('')}</select>` : ''}
      <label>状態</label><select id="s"></select>
      <label${hide(f.prio)}>優先度</label><select id="p"${hide(f.prio)}></select>${f.prio ? '' : '<span></span><span></span>'}
      <label id="cl" style="grid-column: 1">カテゴリ</label><div class="cats" id="c"></div>
    </div>`;
  item.parentElement!.insertBefore(host, item);

  // 開始日は期限と同じ行の左、予定工数は繰り返しと同じ行の左に置く（DEADLINE_LAYOUT_CSS）。
  // 期限の行が見つからなければ、拡張の欄の上に縦に並べる
  if (!document.getElementById('st-deadline-layout')) {
    const st = document.createElement('style');
    st.id = 'st-deadline-layout';
    st.textContent = DEADLINE_LAYOUT_CSS;
    document.head.appendChild(st);
  }
  const shadowBox = (cls: string, html: string) => {
    const el = document.createElement('div');
    el.className = cls;
    const r = el.attachShadow({ mode: 'open' });
    r.innerHTML = `<style>${DATES_CSS}</style>${html}`;
    return [el, r] as const;
  };
  const [dates, droot] = shadowBox('st-start', `
    <div class="row"><label>開始日：</label><span class="vw"><span class="val" id="sv"></span><input id="sd" class="pick" type="date"></span><span class="to">〜</span></div>`);
  const [quick, qroot] = shadowBox('st-startq', `
    <div class="quick" style="padding-left: 75px"><a data-d="0">今日</a><a data-d="1">明日</a><a data-d="7">1週間後</a><a class="none" data-d="">設定しない</a></div>`);
  const [estItem, eroot] = shadowBox('st-est', `
    <div class="row"><label>予定工数：</label><input id="h" type="number" min="0" step="0.25"><span class="u">h</span></div>`);
  const deadline = modal.querySelector('.taskModal__deadlineBox')?.closest('.taskModal__item') as HTMLElement | null;
  if (deadline) {
    deadline.dataset.stDl = '1';
    if (f.start) deadline.insertBefore(quick, deadline.firstChild);
    if (f.start) deadline.insertBefore(dates, deadline.firstChild);
    if (f.est) deadline.appendChild(estItem);
  } else {
    for (const [on, el] of [[f.start, dates], [f.start, quick], [f.est, estItem]] as const) {
      if (!on) continue;
      el.classList.add('taskModal__item');
      item.parentElement!.insertBefore(el, host);
    }
  }

  // メッセージは、ノートの行のすぐ下に置く（拡張の項目として備考の行に持つ）
  const msg = document.createElement('div');
  msg.className = 'taskModal__item';
  const mroot = msg.attachShadow({ mode: 'open' });
  const noteItem = modal.querySelector('.taskModal__noteLnkBox')?.closest('.taskModal__item');
  if (noteItem?.parentElement) noteItem.parentElement.insertBefore(msg, noteItem.nextSibling);
  let msgKey = '';

  // メッセージの「タスク化」から開いた新規作成なら、そのメッセージを入れておく（要らなければ外せる）
  const fromChat = lastChat && Date.now() - lastChat.at < 60_000 ? lastChat.id : 0;
  lastChat = null;
  if (fromChat && !isEdit() && (modal.textContent ?? '').slice(0, 200).includes('新規タスク作成')) {
    ctx.fetchChat(fromChat).then(
      (c) => {
        if (meta.chat || !modal.isConnected) return;
        meta.chat = c.chatGroupId;
        meta.chatMsg = c.id;
        meta.chatText = c.text.slice(0, 40) || undefined;
        // Stock も、このタスクをこのメッセージグループに結び付ける（作成・完了はそこに Stock が知らせる）
        meta.chatNative = true;
        paint();
      },
      () => {},
    );
  }

  const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const sSel = $<HTMLSelectElement>('s');
  const pSel = $<HTMLSelectElement>('p');
  const sd = droot.getElementById('sd') as HTMLInputElement;
  const sv = droot.getElementById('sv') as HTMLElement;
  const showStart = () => {
    sv.textContent = meta.start ? shortDate(meta.start) : '未設定';
    sv.classList.toggle('empty', !meta.start);
    if (sd.value !== (meta.start ?? '')) sd.value = meta.start ?? '';
  };
  const h = eroot.getElementById('h') as HTMLInputElement;
  const jSel = root.getElementById('j') as HTMLSelectElement | null;
  const catLabel = $<HTMLElement>('cl');
  const catBox = $<HTMLElement>('c');
  let optionsFor = '';

  // ステータス・優先度・カテゴリは、選んでいるプロジェクトの一式から選ぶ
  const project = () => resolveProject(meta, config);
  const scheme = () => schemeOf(config, project());
  const catInputs = () => [...catBox.querySelectorAll<HTMLInputElement>('input[data-cat]')];

  const paint = () => {
    const sc = scheme();
    // 新規作成では完了扱いのステータスを選ばせない（標準の画面に完了の選択が無い）
    const key = `${isEdit() ? 'edit' : 'new'}:${project() ?? ''}`;
    if (optionsFor !== key) {
      optionsFor = key;
      sSel.innerHTML = sc.statuses.filter((s) => isEdit() || !s.closed).map((s) => opt(s.id, s.name)).join('');
      pSel.innerHTML = opt('', '（なし）') + sc.priorities.map((x) => opt(x.id, x.name)).join('');
      const showCats = f.cats && sc.categories.length > 0;
      catLabel.style.display = catBox.style.display = showCats ? '' : 'none';
      catBox.innerHTML = sc.categories.map((c) => `<label><input type="checkbox" data-cat="${c.id}">${esc(c.name)}</label>`).join('');
      catInputs().forEach((c) =>
        c.addEventListener('change', () => {
          const list = catInputs().filter((x) => x.checked).map((x) => x.dataset.cat!);
          meta.cats = list.length ? list : undefined;
        }),
      );
    }
    const mkey = `${meta.chat ?? ''}:${meta.chatMsg ?? ''}`;
    if (msg.isConnected && mkey !== msgKey) {
      msgKey = mkey;
      renderMessageRow(mroot, mkey, ctx, meta.chat ? { group: meta.chat, msg: meta.chatMsg, text: meta.chatText } : null, (v) => {
        // 付け替えたら、Stock が知らせる先（タスク化したメッセージのグループ）とは別になる
        if (!v || v.group !== meta.chat) meta.chatNative = undefined;
        meta.chat = v?.group;
        meta.chatMsg = v?.msg;
        meta.chatText = v?.text;
        msgKey = `${meta.chat ?? ''}:${meta.chatMsg ?? ''}`;
      });
    }
    const active = root.activeElement;
    if (active !== sSel) sSel.value = resolveStatus(nativeStatus(), meta.status, sc);
    if (active !== pSel) pSel.value = sc.priorities.some((x) => x.id === meta.prio) ? meta.prio! : '';
    if (jSel && active !== jSel) jSel.value = project() ?? '';
    showStart();
    if (eroot.activeElement !== h) h.value = meta.est != null ? String(meta.est) : '';
    catInputs().forEach((c) => (c.checked = (meta.cats ?? []).includes(c.dataset.cat!)));
  };

  const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
  sSel.addEventListener('change', () => {
    meta.status = sSel.value;
    const closed = !!scheme().statuses.find((s) => s.id === sSel.value)?.closed;
    // 完了扱いかどうかを、標準の「未完了／完了」にも合わせる
    const r = radios()[closed ? 1 : 0];
    if (r && !r.checked) r.click();
  });
  pSel.addEventListener('change', () => (meta.prio = pSel.value || undefined));
  jSel?.addEventListener('change', () => {
    meta.proj = jSel.value || undefined;
    paint();
  });
  const pickStart = () => {
    meta.start = sd.value || undefined;
    showStart();
  };
  sd.addEventListener('input', pickStart);
  sd.addEventListener('change', pickStart);
  // 期限と同じく「今日・明日・1週間後・設定しない」で入れられるように
  qroot.querySelectorAll<HTMLAnchorElement>('.quick a').forEach((a) =>
    a.addEventListener('click', () => {
      const d = a.dataset.d;
      meta.start = d ? ymd(addDays(new Date(), Number(d))) : undefined;
      showStart();
    }),
  );
  h.addEventListener('input', () => (meta.est = num(h.value)));

  const timer = window.setInterval(() => {
    if (!modal.isConnected) return window.clearInterval(timer);
    if (submitting) return;
    // 備考に行があれば（開いた直後・読み込み直後）、欄へ移して備考からは外す
    const parsed = splitComment(textarea.value);
    if (parsed.note !== textarea.value) {
      meta = parsed.meta;
      setReactValue(textarea, parsed.note);
    }
    paint();
  }, 200);

  form.addEventListener(
    'submit',
    (e) => {
      if (passing) {
        passing = false;
        return;
      }
      // 標準の完了・再開の選択と食い違わないステータスにそろえる
      const sc = scheme();
      const status = resolveStatus(nativeStatus(), meta.status ?? sSel.value, sc);
      const next: TaskMeta = { ...meta, status: meta.status || status !== resolveStatus(nativeStatus(), undefined, sc) ? status : undefined };
      const full = joinComment(textarea.value, next);
      if (full === textarea.value) return; // 拡張項目が無ければ、標準の保存をそのまま通す
      e.preventDefault();
      e.stopImmediatePropagation();
      submitting = true;
      setReactValue(textarea, full);
      // React の状態に反映されてから、標準の保存をやり直す
      window.setTimeout(() => {
        passing = true;
        const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
        if (btn) form.requestSubmit(btn);
        else form.requestSubmit();
        // 入力不備などで閉じなかったときは、行を備考から外した状態に戻す
        window.setTimeout(() => (submitting = false), 1500);
      }, 80);
    },
    true,
  );

  paint();
  return true;
}

let configPromise: Promise<NativeCtx> | null = null;

/** DOM の変化のたびに呼ぶ。まだ欄を付けていないダイアログがあれば付ける。 */
export function watchNativeModal(loadConfig: () => Promise<NativeCtx>) {
  const modal = document.querySelector<HTMLElement>('.taskModal');
  if (!modal || modal.dataset[MARK]) return;
  if (!modal.querySelector('.taskModal__comment')) return;
  modal.dataset[MARK] = '1';
  configPromise ??= loadConfig().catch((e) => {
    configPromise = null;
    throw e;
  });
  configPromise.then(
    (ctx) => {
      if (modal.isConnected && !attach(modal, ctx)) delete modal.dataset[MARK];
    },
    () => delete modal.dataset[MARK],
  );
}

/** 設定を変えたあとに呼ぶ。次に開くダイアログで読み直す。 */
export function resetNativeConfig() {
  configPromise = null;
}
