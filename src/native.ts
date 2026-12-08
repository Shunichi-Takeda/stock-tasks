import { joinComment, resolveProject, resolveStatus, splitComment } from './model/meta';
import { ymd } from './model/dates';
import { schemeOf } from './model/scheme';
import type { Config, TaskMeta } from './model/types';

/**
 * Stock 標準のタスク作成・編集ダイアログ（.taskModal）に、拡張項目の欄を差し込む。
 *
 * - 備考の末尾の [st:{...}] の行は、開いている間は備考欄から外し、欄の値として見せる
 * - 「保存」が押されたら、その瞬間に行を備考へ戻してから、標準の保存処理に渡す
 *   （拡張からは API を呼ばない。保存するのは Stock の画面自身）
 */
const MARK = 'stTasksAttached';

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

function attach(modal: HTMLElement, config: Config) {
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
  if (f.start && !isEdit() && (modal.textContent ?? '').slice(0, 200).includes('新規タスク作成')) meta.start = ymd(new Date());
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
      <label${hide(f.start)}>開始日</label><input id="sd" type="date"${hide(f.start)}>
      <label${hide(f.est)}>予定工数（h）</label><input id="h" type="number" min="0" step="0.25"${hide(f.est)}>
      <label${hide(f.act)}>実績工数（h）</label><input id="ah" type="number" min="0" step="0.25"${hide(f.act)}>
      <label id="cl" style="grid-column: 1">カテゴリ</label><div class="cats" id="c"></div>
    </div>`;
  item.parentElement!.insertBefore(host, item);

  const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const sSel = $<HTMLSelectElement>('s');
  const pSel = $<HTMLSelectElement>('p');
  const sd = $<HTMLInputElement>('sd');
  const h = $<HTMLInputElement>('h');
  const ah = $<HTMLInputElement>('ah');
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
    const active = root.activeElement;
    if (active !== sSel) sSel.value = resolveStatus(nativeStatus(), meta.status, sc);
    if (active !== pSel) pSel.value = sc.priorities.some((x) => x.id === meta.prio) ? meta.prio! : '';
    if (jSel && active !== jSel) jSel.value = project() ?? '';
    if (active !== sd) sd.value = meta.start ?? '';
    if (active !== h) h.value = meta.est != null ? String(meta.est) : '';
    if (active !== ah) ah.value = meta.act != null ? String(meta.act) : '';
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
  sd.addEventListener('input', () => (meta.start = sd.value || undefined));
  h.addEventListener('input', () => (meta.est = num(h.value)));
  ah.addEventListener('input', () => (meta.act = num(ah.value)));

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

let configPromise: Promise<Config> | null = null;

/** DOM の変化のたびに呼ぶ。まだ欄を付けていないダイアログがあれば付ける。 */
export function watchNativeModal(loadConfig: () => Promise<Config>) {
  const modal = document.querySelector<HTMLElement>('.taskModal');
  if (!modal || modal.dataset[MARK]) return;
  if (!modal.querySelector('.taskModal__comment')) return;
  modal.dataset[MARK] = '1';
  configPromise ??= loadConfig().catch((e) => {
    configPromise = null;
    throw e;
  });
  configPromise.then(
    (config) => {
      if (modal.isConnected && !attach(modal, config)) delete modal.dataset[MARK];
    },
    () => delete modal.dataset[MARK],
  );
}

/** 設定を変えたあとに呼ぶ。次に開くダイアログで読み直す。 */
export function resetNativeConfig() {
  configPromise = null;
}
