import { useState } from 'preact/hooks';
import { decodeCsvBytes } from '../io/csv';
import { exportRows, importRows, taskToRow, type Format, type Row } from '../io/exchange';
import { planImport } from '../io/plan';
import { ymd } from '../model/dates';
import type { Task } from '../model/types';
import type { Store } from '../store';
import { newId } from './Settings';

function download(name: string, text: string) {
  // Excel でも文字化けしないよう BOM を付ける
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 取り込み・書き出し。設定画面の中に出す。 */
export function ImportExport(p: { store: Store; filtered: Task[]; onImported: () => void }) {
  const data = p.store.snap;
  const [parsed, setParsed] = useState<{ format: Format; rows: Row[]; unknown: string[]; dup: number } | null>(null);
  const [addMissing, setAddMissing] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');

  const doExport = (format: Format) => {
    const rows = p.filtered.map((t) => taskToRow(t, data.config, p.store.memberMap()));
    download(`stock-tasks_${format}_${ymd(new Date())}.csv`, exportRows(rows, format));
  };

  const onFile = async (file: File | undefined) => {
    setErr('');
    setDone('');
    if (!file) return;
    try {
      // すでに取り込んだキーを飛ばすため、完了済みも読んでおく
      await p.store.ensureClosed();
      const r = importRows(decodeCsvBytes(await file.arrayBuffer()));
      const have = new Set(p.store.snap.tasks.map((t) => t.meta.src).filter(Boolean));
      const rows = r.rows.filter((x) => !x.key || !have.has(x.key));
      setParsed({ ...r, rows, dup: r.rows.length - rows.length });
    } catch (e) {
      setErr(`CSV を読めませんでした: ${e instanceof Error ? e.message : e}`);
    }
  };

  const plan = parsed ? planImport(parsed.rows, data.config, data.members, addMissing, newId) : null;

  const run = async () => {
    if (!plan) return;
    setErr('');
    setProgress(0);
    try {
      // タスクが参照する id を先に確定させるため、設定を先に保存する
      if (plan.configChanged) await p.store.saveConfig(plan.config);
      await p.store.createMany(plan.tasks, setProgress);
      await p.store.reload();
      p.onImported();
      setDone(`${plan.tasks.length} 件を取り込みました。`);
      setParsed(null);
    } catch (e) {
      setErr(`${e instanceof Error ? e.message : e}\n途中まで作成されている可能性があります。同じ CSV をもう一度選ぶと、取り込み済みのキーは飛ばします。`);
      await p.store.reload();
    }
    setProgress(null);
  };

  return (
    <>
        {err && <div class="err" style={{ margin: 0 }}>{err}</div>}
        {done && <div class="hint" style={{ color: '#2e8b57' }}>{done}</div>}

        <h3>書き出し</h3>
        <div class="hint">いまの絞り込みで表示している {p.filtered.length} 件を CSV にします。</div>
        <div class="row" style={{ marginTop: '6px' }}>
          <button class="btn" onClick={() => doExport('backlog')}>Backlog 形式で書き出す</button>
          <button class="btn" onClick={() => doExport('jira')}>JIRA 形式で書き出す</button>
        </div>

        <h3>取り込み</h3>
        <div class="hint">
          Backlog の課題一覧の「CSV 出力」、または JIRA の「CSV エクスポート」のファイルを選びます（形式は列名から判定。Shift_JIS も可）。
          1行ごとに Stock のタスクを作ります。依頼者はあなたになります。
        </div>
        <div class="row" style={{ marginTop: '6px' }}>
          <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.currentTarget.files?.[0])} />
        </div>

        {parsed && plan && (
          <>
            <div>
              形式: <b>{parsed.format === 'jira' ? 'JIRA' : 'Backlog'}</b>　取り込む件数: <b>{plan.tasks.length}</b>
              {parsed.dup > 0 && `（取り込み済みの ${parsed.dup} 件は飛ばします）`}
            </div>
            <label>
              <input type="checkbox" checked={addMissing} onChange={() => setAddMissing(!addMissing)} /> CSV にあって設定に無い状態・優先度・カテゴリ・プロジェクトを、設定に追加する
            </label>
            {plan.configChanged && (
              <div class="hint">
                追加: {[
                  plan.added.projects.length && `プロジェクト（${plan.added.projects.join('、')}）`,
                  plan.added.statuses.length && `状態（${plan.added.statuses.join('、')}）`,
                  plan.added.priorities.length && `優先度（${plan.added.priorities.join('、')}）`,
                  plan.added.categories.length && `カテゴリ（${plan.added.categories.join('、')}）`,
                ].filter(Boolean).join(' / ')}
              </div>
            )}
            {plan.unmatched.size > 0 && (
              <div class="hint" style={{ color: '#c7254e' }}>
                Stock のメンバーに見つからない担当者（担当者なしで作ります）:{' '}
                {[...plan.unmatched].map(([n, c]) => `${n}（${c}件）`).join('、')}
              </div>
            )}
            {parsed.unknown.length > 0 && <div class="hint">使わない列: {parsed.unknown.join('、')}</div>}
            <div style={{ maxHeight: '220px', overflow: 'auto', margin: '8px 0' }}>
              <table class="pv">
                <thead><tr><th>キー</th><th>件名</th><th>状態</th><th>優先度</th><th>担当者</th><th>開始日</th><th>期限日</th><th>予定h</th></tr></thead>
                <tbody>
                  {parsed.rows.slice(0, 50).map((r, i) => (
                    <tr key={i}><td>{r.key}</td><td>{r.title}</td><td>{r.status}</td><td>{r.priority}</td><td>{r.assignee}</td><td>{r.start}</td><td>{r.due}</td><td>{r.est ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
              {parsed.rows.length > 50 && <div class="hint">先頭 50 件を表示しています。</div>}
            </div>
            <button class="btn blue" disabled={progress != null || plan.tasks.length === 0} onClick={run}>
              {progress != null ? `取り込み中… ${progress} / ${plan.tasks.length}` : `${plan.tasks.length} 件を Stock のタスクとして作成する`}
            </button>
          </>
        )}
    </>
  );
}
