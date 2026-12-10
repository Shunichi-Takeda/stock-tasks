import { useState } from 'preact/hooks';
import { chatMode, cloneScheme, noteMode, schemeOf, validScheme } from '../model/scheme';
import type { Config, Department, Fields, Member, NotifyMode, OptionDef, ProjectDef, Scheme, StatusDef, Task } from '../model/types';
import { WEEK_LAYOUTS, type WeekLayout } from '../model/dates';
import type { Store } from '../store';
import { Modal, type Actions, type Data } from './common';
import { ImportExport } from './ImportExport';

export const newId = () => Math.random().toString(36).slice(2, 8);
const PALETTE = ['#ed8077', '#4488c5', '#5eb5a6', '#b0be3c', '#886aea', '#ffc900', '#11c1f3', '#f28b3c', '#888888'];
const color = (n: number) => PALETTE[n % PALETTE.length];

function Rows<T extends OptionDef>(p: { items: T[]; onChange: (xs: T[]) => void; extra?: (x: T, set: (x: T) => void) => preact.ComponentChildren; canDelete?: (x: T) => boolean }) {
  const set = (i: number, x: T) => p.onChange(p.items.map((v, j) => (j === i ? x : v)));
  const swap = (i: number, j: number) => {
    const xs = [...p.items];
    [xs[i], xs[j]] = [xs[j], xs[i]];
    p.onChange(xs);
  };
  return (
    <>
      {p.items.map((x, i) => (
        <div class="row" key={x.id}>
          <input type="color" value={x.color} onInput={(e) => set(i, { ...x, color: e.currentTarget.value })} />
          <input type="text" value={x.name} onInput={(e) => set(i, { ...x, name: e.currentTarget.value })} style={{ width: '220px' }} />
          {p.extra?.(x, (v) => set(i, v))}
          <button class="btn" disabled={i === 0} onClick={() => swap(i, i - 1)}>↑</button>
          <button class="btn" disabled={i === p.items.length - 1} onClick={() => swap(i, i + 1)}>↓</button>
          <button class="btn" disabled={p.canDelete ? !p.canDelete(x) : false} onClick={() => p.onChange(p.items.filter((_, j) => j !== i))}>削除</button>
        </div>
      ))}
    </>
  );
}

/** ステータス・優先度・カテゴリの一式の編集。共通と、プロジェクトごとに使う。 */
/**
 * 優先して出す部署の並び。担当者などの選択肢で、ここに並べた部署の人を上から順に先に出す。
 * 並べなかった部署の人は「その他」として後ろに出る（選べなくなるわけではない）。
 */
function DeptEditor(p: { depts: number[]; departments: Department[]; members: Member[]; onChange: (xs: number[]) => void }) {
  const name = new Map(p.departments.map((d) => [d.id, d.name]));
  const count = (id: number) => p.members.filter((m) => m.deptId === id).length;
  // もう無い部署は出さない（保存するときに消える）
  const list = p.depts.filter((id) => name.has(id));
  const rest = p.departments.filter((d) => !list.includes(d.id));
  const swap = (i: number, j: number) => {
    const xs = [...list];
    [xs[i], xs[j]] = [xs[j], xs[i]];
    p.onChange(xs);
  };
  const others = p.members.filter((m) => m.deptId == null || !list.includes(m.deptId)).length;
  return (
    <>
      <h3>優先して表示するメンバー（部署ごと。上から順に出ます）</h3>
      {p.departments.length === 0 ? (
        <div class="hint">このチームには部署がありません。部署は、Stock の管理画面（メンバーの管理）で作れます。</div>
      ) : (
        <>
          {list.map((id, i) => (
            <div class="row" key={id}>
              <span class="deptname">{i + 1}. {name.get(id)}<span class="hint">　{count(id)} 名</span></span>
              <button class="btn" disabled={i === 0} onClick={() => swap(i, i - 1)}>↑</button>
              <button class="btn" disabled={i === list.length - 1} onClick={() => swap(i, i + 1)}>↓</button>
              <button class="btn" onClick={() => p.onChange(list.filter((x) => x !== id))}>外す</button>
            </div>
          ))}
          {rest.length > 0 && (
            <div class="row">
              <select value="" onChange={(e) => e.currentTarget.value && p.onChange([...list, Number(e.currentTarget.value)])}>
                <option value="">＋ 部署を追加…</option>
                {rest.map((d) => <option key={d.id} value={String(d.id)}>{d.name}（{count(d.id)} 名）</option>)}
              </select>
            </div>
          )}
          <div class="hint">
            {list.length === 0
              ? '部署を並べると、担当者を選ぶときに、その部署の人が部署ごとに先に出ます。何も並べなければ、全員を名前の順に出します。'
              : `担当者・担当者の絞り込み・分析の「人」で、この順に部署ごとに出ます。並べていない部署の人（${others} 名）は「その他」として後ろに出ます。`}
          </div>
        </>
      )}
    </>
  );
}

function SchemeEditor(p: { scheme: Scheme; fields: Fields; departments: Department[]; members: Member[]; onChange: (s: Scheme) => void }) {
  const s = p.scheme;
  // 未完了のステータスは、完了扱いの列より左に入れる
  const addStatus = () => {
    const item = { id: newId(), name: '新しいステータス', color: color(s.statuses.length), closed: false };
    const at = s.statuses.findIndex((x) => x.closed);
    const statuses = [...s.statuses];
    statuses.splice(at < 0 ? statuses.length : at, 0, item);
    p.onChange({ ...s, statuses });
  };
  const canDeleteStatus = (x: StatusDef) => s.statuses.filter((y) => y.closed === x.closed).length > 1;
  return (
    <>
      <h3>ステータス（ボードの列。上から順に左から並びます）</h3>
      <Rows
        items={s.statuses}
        onChange={(statuses) => p.onChange({ ...s, statuses })}
        canDelete={canDeleteStatus}
        extra={(x, set) => (
          <label title="この列に入れたタスクは、Stock 側で完了になります">
            <input type="checkbox" checked={x.closed} onChange={() => set({ ...x, closed: !x.closed })} /> 完了扱い
          </label>
        )}
      />
      <button class="btn" onClick={addStatus}>＋ ステータスを追加</button>
      <div class="hint">削除したステータスのタスクは、先頭の未完了（または完了）のステータスに入ります。</div>

      {p.fields.prio && (
        <>
          <h3>優先度</h3>
          <Rows items={s.priorities} onChange={(priorities) => p.onChange({ ...s, priorities })} />
          <button class="btn" onClick={() => p.onChange({ ...s, priorities: [...s.priorities, { id: newId(), name: '新しい優先度', color: color(s.priorities.length) }] })}>
            ＋ 優先度を追加
          </button>
        </>
      )}

      {p.fields.cats && (
        <>
          <h3>カテゴリ</h3>
          <Rows items={s.categories} onChange={(categories) => p.onChange({ ...s, categories })} />
          <button class="btn" onClick={() => p.onChange({ ...s, categories: [...s.categories, { id: newId(), name: '新しいカテゴリ', color: color(s.categories.length + 4) }] })}>
            ＋ カテゴリを追加
          </button>
        </>
      )}

      <h3>カレンダーの週の並び（初期値）</h3>
      <div class="row">
        <select value={s.cal ?? 'mon'} onChange={(e) => p.onChange({ ...s, cal: e.currentTarget.value === 'mon' ? undefined : (e.currentTarget.value as WeekLayout) })}>
          {WEEK_LAYOUTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>
      <div class="hint">カレンダーを開いたときの並びです。各自が、カレンダーの画面で自分用に選び直せます。</div>

      <h3>メッセージへの知らせ</h3>
      <div class="row">
        <label>ノート</label>
        <select value={noteMode(s)} onChange={(e) => p.onChange(withNotify(s, { notifyNote: e.currentTarget.value as NotifyMode }))}>
          <option value="off">知らせない</option>
          <option value="close">完了時のみ</option>
          <option value="all">状態の変更すべて</option>
        </select>
        <label style={{ marginLeft: '16px' }}>メッセージ</label>
        <select value={chatMode(s)} onChange={(e) => p.onChange(withNotify(s, { notifyChat: e.currentTarget.value as NotifyMode }))}>
          <option value="off">知らせない</option>
          <option value="close">作成・完了時のみ</option>
          <option value="all">作成・状態の変更すべて</option>
        </select>
      </div>
      <div class="hint">
        変えた人の発言として、タスクのノート・タスクに付けたメッセージのグループに投稿します。続けて変えたときは 30 秒ほど待って 1 件にまとめます（元に戻したら投稿しません）。<br />
        ノートは依頼者に、メッセージは依頼者と担当者にメンションし、未読と通知はその人たちだけに付きます（自分は除きます。宛先がいなければ投稿しません）。<br />
        完了・再開・担当者・期限の変更は、これとは別に Stock が知らせます（止められません）。そのため、ノートの「完了時のみ」と「知らせない」は、拡張からは何も投稿しない点で同じです。メッセージの「タスク化」から作ったタスクは、作成と完了を Stock がそのメッセージに知らせるので、拡張からは重ねて送りません。
      </div>

      <DeptEditor depts={s.depts ?? []} departments={p.departments} members={p.members} onChange={(depts) => p.onChange({ ...s, depts })} />
    </>
  );
}

/** 知らせの範囲を変える。旧設定の post は、ここで新しい項目に置き換える */
function withNotify(s: Scheme, p: Partial<Pick<Scheme, 'notifyNote' | 'notifyChat'>>): Scheme {
  const { post: _old, ...rest } = s;
  return { ...rest, notifyNote: noteMode(s), notifyChat: chatMode(s), ...p };
}

const FIELD_LABELS: [keyof Fields, string][] = [
  ['start', '開始日'],
  ['est', '予定工数（h）'],
  ['prio', '優先度'],
  ['cats', 'カテゴリ'],
];

/**
 * 設定画面。左で対象を選ぶ。
 * - 全体: 拡張項目を使うかどうか、プロジェクトの一覧（全体用の完了済みタスクに保存）
 * - 共通: プロジェクトなしのタスクの一式（同上）
 * - 各プロジェクト: そのプロジェクトの一式（プロジェクトごとの完了済みタスクに保存）
 */
export function Settings(p: { data: Data; actions: Actions; store: Store; filtered: Task[]; onClose: () => void }) {
  const [opened] = useState<Config>(p.data.config);
  const [cfg, setCfg] = useState<Config>(p.data.config);
  const [tab, setTab] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const addProject = () => {
    const item: ProjectDef = { id: newId(), name: '新しいプロジェクト', color: color(cfg.projects.length + 2) };
    // 新しいプロジェクトは、共通の一式を写して始める
    setCfg({ ...cfg, projects: [...cfg.projects, item], schemes: { ...cfg.schemes, [item.id]: cloneScheme(cfg.base) } });
  };
  const setProjects = (projects: ProjectDef[]) => {
    if (tab !== 'all' && tab !== 'base' && tab !== 'io' && !projects.some((x) => x.id === tab)) setTab('all');
    setCfg({ ...cfg, projects });
  };
  const setScheme = (id: string, s: Scheme) => setCfg(id === 'base' ? { ...cfg, base: s } : { ...cfg, schemes: { ...cfg.schemes, [id]: s } });

  const save = async () => {
    const targets: [string, Scheme][] = [['共通', cfg.base], ...cfg.projects.map((x): [string, Scheme] => [x.name, schemeOf(cfg, x.id)])];
    if (cfg.projects.some((x) => !x.name.trim())) return setErr('名前が空のプロジェクトがあります。');
    for (const [name, s] of targets) {
      if ([...s.statuses, ...s.priorities, ...s.categories].some((x) => !x.name.trim())) return setErr(`「${name}」に、名前が空の行があります。`);
      if (!validScheme(s)) return setErr(`「${name}」には、「完了扱い」のステータスと、そうでないステータスが、それぞれ1つ以上必要です。`);
    }
    setBusy(true);
    try {
      // 一覧から消したプロジェクトの一式は持ち越さない
      const schemes = Object.fromEntries(cfg.projects.map((x) => [x.id, schemeOf(cfg, x.id)]));
      // 開いたときの設定を添えて、自分が変えた所だけを書く（同時に他の人が変えた所は残す）
      await p.actions.saveConfig({ ...cfg, schemes }, opened);
      p.onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const current = cfg.projects.find((x) => x.id === tab);

  return (
    <Modal
      title="Stock Tasks の設定（チーム共通）"
      onClose={p.onClose}
      footer={
        <>
          {tab === 'io' ? (
            <button class="btn" onClick={p.onClose}>閉じる</button>
          ) : (
            <>
              <button class="btn" onClick={p.onClose}>キャンセル</button>
              <button class="btn blue" disabled={busy} onClick={save}>{busy ? '保存中…' : '保存'}</button>
            </>
          )}
        </>
      }
    >
      <div class="setwrap">
        <nav class="setnav">
          <button class={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>全体</button>
          <button class={tab === 'base' ? 'on' : ''} onClick={() => setTab('base')}>共通（プロジェクトなし）</button>
          {cfg.projects.length > 0 && <div class="cap">プロジェクト</div>}
          {cfg.projects.map((x) => (
            <button key={x.id} class={tab === x.id ? 'on' : ''} onClick={() => setTab(x.id)}>
              <span class="dot" style={{ background: x.color }} />{x.name || '（名前なし）'}
            </button>
          ))}
          <div class="cap">データ</div>
          <button class={tab === 'io' ? 'on' : ''} onClick={() => setTab('io')}>取り込み・書き出し</button>
        </nav>

        <div class="set">
          {err && <div class="err" style={{ margin: 0 }}>{err}</div>}

          {tab === 'all' && (
            <>
              <div class="hint">
                チームの全員に共通の設定です。Stock の中の完了済みタスク「{'【Stock Tasks 設定】消さないでください'}」の備考に保存します。
              </div>

              <h3>使う拡張項目</h3>
              <div class="checks">
                {FIELD_LABELS.map(([k, label]) => (
                  <label key={k}>
                    <input type="checkbox" checked={cfg.fields[k]} onChange={() => setCfg({ ...cfg, fields: { ...cfg.fields, [k]: !cfg.fields[k] } })} /> {label}
                  </label>
                ))}
              </div>
              <div class="hint">
                外した項目は、ボード・カレンダー・編集画面・Stock 標準のタスク画面の欄・絞り込みから消えます。タスクに入れてあった値は消えず、戻せばまた出ます。
              </div>

              <h3>プロジェクト（タスクをまとめる単位）</h3>
              <Rows<ProjectDef>
                items={cfg.projects}
                onChange={setProjects}
                extra={(x, set) => (
                  <input
                    type="text"
                    placeholder="キー（例: STOCK_DEV）"
                    title="取り込んだタスクのキーがこれで始まると、このプロジェクトに入ります"
                    value={x.key ?? ''}
                    onInput={(e) => set({ ...x, key: e.currentTarget.value.trim() || undefined })}
                    style={{ width: '170px' }}
                  />
                )}
              />
              <button class="btn" onClick={addProject}>＋ プロジェクトを追加</button>
              <div class="hint">
                プロジェクトごとに、ステータス・優先度・カテゴリを別々に持てます（左の一覧から選んで編集）。プロジェクトごとの設定は、
                完了済みタスク「{'【Stock Tasks 設定】プロジェクト「名前」消さないでください'}」に1件ずつ保存します。
                キーを入れると、Backlog・JIRA から取り込んだタスク（キーが「STOCK_DEV-12」など）が自動でそのプロジェクトに入ります。
                削除したプロジェクトのタスクは「プロジェクトなし」になります（設定用のタスクは Stock に残ります）。
              </div>
            </>
          )}

          {tab === 'io' && (
            // 取り込みで設定（プロジェクト・ステータスなど）が増えたら、編集中の内容も読み直す
            <ImportExport store={p.store} filtered={p.filtered} onImported={() => setCfg(p.store.snap.config)} />
          )}

          {tab === 'base' && (
            <>
              <div class="hint">プロジェクトに入っていないタスクが使う設定です。新しいプロジェクトを作るときの初期値にもなります。全体用の完了済みタスクに保存します。</div>
              <SchemeEditor scheme={cfg.base} fields={cfg.fields} departments={p.data.departments} members={p.data.members} onChange={(s) => setScheme('base', s)} />
            </>
          )}

          {current && (
            <>
              <div class="hint">
                プロジェクト「{current.name}」のタスクだけに効く設定です。完了済みタスク「{`【Stock Tasks 設定】プロジェクト「${current.name}」消さないでください`}」に保存します。
              </div>
              <SchemeEditor scheme={schemeOf(cfg, current.id)} fields={cfg.fields} departments={p.data.departments} members={p.data.members} onChange={(s) => setScheme(current.id, s)} />
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
