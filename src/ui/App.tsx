import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { NO_PROJECT, applyFilter, decodeState, detailCount, encodeState, filterOnly, purposeOf, purposePatch, type Purpose, type ViewState } from '../model/filter';
import { mergedScheme } from '../model/scheme';
import type { Store } from '../store';
import { Board } from './Board';
import { Calendar } from './Calendar';
import { Gantt } from './Gantt';
import { orderMembers } from '../model/members';
import { MultiSelect, fmtH } from './common';
import { Settings } from './Settings';
import { FeedbackMenu } from './Feedback';
import { alive } from '../alive';
import { Dashboard } from './Dashboard';
import { TaskDialog } from './TaskDialog';

interface Saved {
  name: string;
  hash: string;
}

function useSaved(domain: string): [Saved[], (xs: Saved[]) => void] {
  const key = `savedFilters:${domain}`;
  const [list, setList] = useState<Saved[]>([]);
  useEffect(() => {
    if (!alive()) return;
    chrome.storage.sync.get(key).then((r) => setList((r[key] as Saved[]) ?? []), () => {});
  }, []);
  return [
    list,
    (xs) => {
      setList(xs);
      // 拡張が更新された後の古い画面では保存できない（画面の中だけ変える）
      if (alive()) chrome.storage.sync.set({ [key]: xs }).catch(() => {});
    },
  ];
}

const SCREEN: Record<string, string> = { board: 'ボード', cal: 'カレンダー', gantt: 'ガント', dash: '分析' };

/** 1段目の用途。幅を取らないよう短い言葉にし、意味は title で補う */
const PURPOSES: [Exclude<Purpose, ''>, string, string][] = [
  ['mine', '自分の担当', '自分が担当のタスク（自分の部署に割り当てたものも含む）'],
  ['got', '頼まれた', '自分が担当で、ほかの人から依頼されたタスク'],
  ['gave', '頼んだ', '自分が依頼者で、ほかの人が担当のタスク'],
  ['all', 'すべて', '担当者・依頼者で絞らない'],
];

export function App(p: { store: Store; state: ViewState; setState: (s: ViewState) => void; teamDomain: string; onClose: () => void }) {
  const { store, state } = p;
  const [, tick] = useReducer((n: number, _a: number) => n + 1, 0);
  useEffect(() => store.subscribe(() => tick(0)), []);
  const snap = store.snap;
  const set = (patch: Partial<ViewState>) => p.setState({ ...state, ...patch });

  const [dialog, setDialog] = useState<'new' | 'settings' | null>(null);
  const [cfgLoading, setCfgLoading] = useState(false);
  // 定期読み込みでは設定を読まないので、設定画面を開く前に他の人の変更を取り込む
  const openSettings = async () => {
    setCfgLoading(true);
    try {
      await store.refreshConfig();
    } catch {
      // 読めなくても、手元の設定で開く（保存の直前に読み直して合わせる）
    } finally {
      setCfgLoading(false);
    }
    setDialog('settings');
  };
  // 子タスクとして追加するときの親
  const [newParent, setNewParent] = useState<number | undefined>(undefined);
  const [saved, setSaved] = useSaved(p.teamDomain);
  const [savedOpen, setSavedOpen] = useState(false);
  // 2段目（詳しく絞る）を開いているか。用途に当たらない担当者・依頼者で絞っているときは、開いておく
  const [detailOpen, setDetailOpen] = useState(() => purposeOf(state) === '');
  const [copied, setCopied] = useState(false);
  const [saveName, setSaveName] = useState('');
  const savedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 分析は完了の数も見るので、完了済みも読む
    if (state.closed || state.view === 'dash') void store.ensureClosed();
  }, [state.closed, state.view, snap.loading]);

  useEffect(() => {
    if (!savedOpen) return;
    const h = (e: Event) => savedRef.current && !e.composedPath().includes(savedRef.current) && setSavedOpen(false);
    window.addEventListener('mousedown', h, true);
    return () => window.removeEventListener('mousedown', h, true);
  }, [savedOpen]);

  const myDept = snap.members.find((m) => m.id === snap.myId)?.deptId ?? null;
  const filtered = useMemo(() => applyFilter(snap.tasks, state, snap.myId, myDept), [snap.tasks, state, snap.myId, myDept]);
  const totalEst = filtered.reduce((s, t) => s + (t.meta.est ?? 0), 0);
  const opened = state.task != null ? snap.tasks.find((t) => t.id === state.task) ?? null : null;

  const ownerHead: { value: number | 'me'; label: string }[] = [
    { value: 'me', label: '自分' },
    { value: 0, label: '（担当者なし）' },
  ];
  // いま見ているプロジェクトの一式（複数・すべてのときは、まとめたもの）
  const scheme = useMemo(() => mergedScheme(snap.config, state.projects), [snap.config, state.projects]);
  // 担当者の絞り込みも、優先する部署の人を先に出す
  const ownerOptions = [
    ...ownerHead,
    ...orderMembers(snap.members, snap.departments, scheme.depts).filter((m) => m.id !== snap.myId).map((m) => ({ value: m.id as number | 'me', label: m.name })),
  ];
  // 誰からの依頼かで絞る
  const requesterOptions: { value: number | 'me'; label: string }[] = [
    { value: 'me', label: '自分' },
    ...orderMembers(snap.members, snap.departments, scheme.depts).filter((m) => m.id !== snap.myId).map((m) => ({ value: m.id as number | 'me', label: m.name })),
  ];
  const fields = snap.config.fields;

  const projectOptions = [
    ...snap.config.projects.map((x) => ({ value: x.id, label: x.name })),
    { value: NO_PROJECT, label: '（プロジェクトなし）' },
  ];
  // 1つのプロジェクトに絞っているときは、新しいタスクをそのプロジェクトに入れる
  const defaultProject = state.projects.length === 1 && state.projects[0] !== NO_PROJECT ? state.projects[0] : '';

  const purpose = purposeOf(state);
  const details = detailCount(state);

  const saveCurrent = () => {
    const name = saveName.trim();
    if (!name) return;
    const hash = encodeState(filterOnly(state));
    // 同じ名前は上書きする
    setSaved([...saved.filter((s) => s.name !== name), { name, hash }]);
    setSaveName('');
    setSavedOpen(false);
  };

  const copyUrl = async () => {
    await navigator.clipboard.writeText(location.origin + location.pathname + encodeState(state));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div class="root">
      <div class="bar">
        <h1>Stock Tasks</h1>
        <div class="tabs">
          <button class={state.view === 'board' ? 'on' : ''} onClick={() => set({ view: 'board' })}>ボード</button>
          <button class={state.view === 'cal' ? 'on' : ''} onClick={() => set({ view: 'cal' })}>カレンダー</button>
          <button class={state.view === 'gantt' ? 'on' : ''} title="いつからいつまでかを、横棒で見ます" onClick={() => set({ view: 'gantt' })}>ガント</button>
          <button class={state.view === 'dash' ? 'on' : ''} onClick={() => set({ view: 'dash' })}>分析</button>
        </div>
        <button class="btn blue" onClick={() => setDialog('new')}>＋ タスクの追加</button>
        <span class="grow" />
        <span class="hint" style={state.view === 'dash' ? { display: 'none' } : undefined}>{filtered.length} 件{totalEst > 0 && ` / 予定 ${fmtH(totalEst)}h`}</span>
        <FeedbackMenu context={() => ({ screen: SCREEN[state.view] ?? state.view, closed: state.closed, shown: filtered.length, fields })} />
        <button class="btn" onClick={() => store.reload()} disabled={snap.loading}>{snap.loading ? '読み込み中…' : '更新'}</button>
        <button class="btn" onClick={openSettings} disabled={cfgLoading}>{cfgLoading ? '設定…' : '設定'}</button>
        <button class="btn" onClick={p.onClose}>閉じる</button>
      </div>

      <div class="filters" style={state.view === 'dash' ? { display: 'none' } : undefined}>
        {snap.config.projects.length > 0 && (
          <MultiSelect label="プロジェクト" options={projectOptions} value={state.projects} onChange={(projects) => set({ projects })} />
        )}
        <div class="tabs purpose">
          {PURPOSES.map(([k, label, title]) => (
            <button key={k} class={purpose === k ? 'on' : ''} title={title} onClick={() => set(purposePatch(k))}>{label}</button>
          ))}
        </div>
        <button class={`toggle${state.late ? ' on' : ''}`} title="期限を過ぎた、未完了のタスクだけを出します" onClick={() => set({ late: !state.late })}>🔥 期限切れ</button>
        <label class="chk">
          <input type="checkbox" checked={state.closed} onChange={() => set({ closed: !state.closed })} /> 完了を含める
        </label>
        <button class={`btn link more${details > 0 ? ' active' : ''}`} onClick={() => setDetailOpen(!detailOpen)}>
          詳しく絞る{details > 0 && `（${details}）`} {detailOpen ? '▴' : '▾'}
        </button>
        {details > 0 && !detailOpen && (
          <button class="btn link clear" title="詳しく絞った条件を外します（プロジェクト・用途・期限切れはそのまま）" onClick={() => set({ ...(purpose ? {} : purposePatch('mine')), statuses: [], priorities: [], categories: [], folders: [], q: '' })}>解除</button>
        )}
        <span class="grow" />
        <div class="sel" ref={savedRef}>
          <button onClick={() => setSavedOpen(!savedOpen)}>保存したフィルター</button>
          {savedOpen && (
            <div class="pop" style={{ left: 'auto', right: 0 }}>
              {saved.length === 0 && <div class="item hint">まだありません</div>}
              {saved.map((s) => (
                <div
                  class="item"
                  key={s.name}
                  onClick={() => {
                    const next = decodeState(s.hash);
                    if (next) p.setState({ ...next, date: state.date });
                    setSavedOpen(false);
                  }}
                >
                  {s.name}
                  <button
                    class="del"
                    title="削除"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSaved(saved.filter((x) => x.name !== s.name));
                    }}
                  >×</button>
                </div>
              ))}
              <div class="sep" />
              <div class="save">
                <input
                  type="text"
                  placeholder="いまの条件に名前を付ける"
                  value={saveName}
                  onInput={(e) => setSaveName(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveCurrent()}
                />
                <button class="btn blue" disabled={!saveName.trim()} onClick={saveCurrent}>保存</button>
              </div>
            </div>
          )}
        </div>
        <button class="btn" onClick={copyUrl}>{copied ? 'コピーしました' : 'URL をコピー'}</button>
      </div>
      {detailOpen && (
        <div class="filters detail" style={state.view === 'dash' ? { display: 'none' } : undefined}>
          <MultiSelect label="担当者" options={ownerOptions} value={state.owners} onChange={(owners) => set({ owners, who: '' })} />
          <MultiSelect label="依頼者" options={requesterOptions} value={state.requesters} onChange={(requesters) => set({ requesters, who: '' })} />
          <MultiSelect label="状態" options={scheme.statuses.map((s) => ({ value: s.id, label: s.name }))} value={state.statuses} onChange={(statuses) => set({ statuses })} />
          {fields.prio && <MultiSelect label="優先度" options={scheme.priorities.map((s) => ({ value: s.id, label: s.name }))} value={state.priorities} onChange={(priorities) => set({ priorities })} />}
          {fields.cats && <MultiSelect label="カテゴリ" options={scheme.categories.map((s) => ({ value: s.id, label: s.name }))} value={state.categories} onChange={(categories) => set({ categories })} />}
          <MultiSelect label="フォルダ" options={snap.folders.map((f) => ({ value: f.id, label: f.name }))} value={state.folders} onChange={(folders) => set({ folders })} />
          <input type="search" placeholder="キーワード" value={state.q} onInput={(e) => set({ q: e.currentTarget.value })} />
        </div>
      )}

      {snap.stale && (
        <div class="info">
          Stock Tasks の新しい版が入りました。このページはそのまま使えますが、他の人の変更の取り込みは止めています。
          <button class="btn" onClick={() => location.reload()}>読み込み直して新しい版にする</button>
        </div>
      )}
      {snap.error && (
        <div class="err">
          {snap.error} <button class="btn link" onClick={() => store.setError(null)}>閉じる</button>
        </div>
      )}
      {snap.truncated && <div class="err">未完了のタスクが多く、一部しか読み込めていません。フォルダなどで絞っても、読み込めていない分は出ません。</div>}
      {state.closed && snap.closedLoaded && <div class="hint" style={{ padding: '4px 16px 0' }}>完了済みは、最近完了した 500 件までを読み込みます。</div>}

      <div class="main">
        {snap.loading && snap.tasks.length === 0 ? (
          <div class="msg">読み込み中…</div>
        ) : state.view === 'dash' ? (
          <Dashboard data={snap} subject={state.dash} onSubject={(dash) => set({ dash })} onOpen={(task) => set({ task })} closedLoaded={snap.closedLoaded} />
        ) : state.view === 'board' ? (
          <Board tasks={filtered} scheme={scheme} data={snap} actions={store} showClosed={state.closed} onOpen={(task) => set({ task })} />
        ) : state.view === 'gantt' ? (
          <Gantt
            scheme={scheme} tasks={filtered} data={snap} actions={store}
            by={state.gBy} scale={state.gScale} date={state.date}
            onNav={(patch) => set(patch)}
            onOpen={(task) => set({ task })}
          />
        ) : (
          <Calendar
            scheme={scheme}
            tasks={filtered}
            data={snap}
            actions={store}
            mode={state.calMode}
            date={state.date}
            onNav={(date, calMode) => set({ date, calMode })}
            onOpen={(task) => set({ task })}
          />
        )}
      </div>

      {opened && dialog !== 'new' && (
        <TaskDialog
          key={opened.id} task={opened} data={snap} actions={store} teamDomain={p.teamDomain}
          onClose={() => set({ task: null })} onOpen={(task) => set({ task })}
          onAddChild={(id) => { setNewParent(id); setDialog('new'); }}
        />
      )}
      {dialog === 'new' && (
        <TaskDialog
          key={`new-${newParent ?? ''}`} task={null} defaultParent={newParent}
          defaultProject={newParent ? snap.tasks.find((x) => x.id === newParent)?.project ?? '' : defaultProject}
          data={snap} actions={store} teamDomain={p.teamDomain}
          onClose={() => { setDialog(null); setNewParent(undefined); }} onOpen={(task) => { setDialog(null); setNewParent(undefined); set({ task }); }}
        />
      )}
      {dialog === 'settings' && <Settings data={snap} actions={store} store={store} filtered={filtered} onClose={() => setDialog(null)} />}
    </div>
  );
}
