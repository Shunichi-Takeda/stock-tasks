import { useMemo } from 'preact/hooks';
import { NO_PROJECT, mergedScheme, schemeOf } from '../model/scheme';
import { STALE_DAYS, computeStats, groupOpen, headline, type Attention } from '../model/stats';
import type { Task } from '../model/types';
import { groupMembers } from '../model/members';
import { MemberOptions, fmtH, type Data } from './common';

/**
 * 分析。1枚で「いまの状況」と「先に手を付けること」が分かるようにする。
 * 見る対象は、人（既定は自分）かプロジェクト。絞り込みの条件は使わず、対象の全タスクを数える。
 */
const BLUE = '#257de0';
const ORANGE = '#f47230';
const CRIT = '#dc3c3d';
const WARN = '#fbb315';
const GOOD = '#0aac23';

const REASON: Record<Attention['reason'], { icon: string; label: (d: number) => string; color: string }> = {
  late: { icon: '⚠', label: (d) => `期限切れ ${d} 日`, color: CRIT },
  week: { icon: '◷', label: (d) => (d === 0 ? '今日が期限' : `あと ${d} 日`), color: WARN },
  stale: { icon: '…', label: (d) => `${d} 日動きなし`, color: '#999' },
};

function Tile(p: { label: string; value: number; unit?: string; sub?: string; accent: string; icon?: string }) {
  return (
    <div class="tile" style={{ borderTopColor: p.accent }}>
      <div class="tl">{p.icon && <span style={{ color: p.accent }}>{p.icon} </span>}{p.label}</div>
      <div class="tv">{p.value}<small>{p.unit ?? '件'}</small></div>
      <div class="ts">{p.sub ?? ' '}</div>
    </div>
  );
}

/** 横棒。1系列なので色は1つ。数は棒の右に文字で出す */
function Bars(p: { rows: { key: string; label: string; value: number; note?: string; color?: string }[]; empty: string }) {
  const max = Math.max(1, ...p.rows.map((r) => r.value));
  if (p.rows.length === 0) return <div class="hint">{p.empty}</div>;
  return (
    <div class="hbars">
      {p.rows.map((r) => (
        <div class="hbar" key={r.key} title={`${r.label}: ${r.value} 件${r.note ? `（${r.note}）` : ''}`}>
          <span class="hl">{r.label}</span>
          <span class="ht"><span class="hf" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? BLUE }} /></span>
          <span class="hv">{r.value}{r.note && <small>　{r.note}</small>}</span>
        </div>
      ))}
    </div>
  );
}

export function Dashboard(p: { data: Data; subject: string; onSubject: (s: string) => void; onOpen: (id: number) => void; closedLoaded: boolean }) {
  const { data } = p;
  const byPerson = !p.subject.startsWith('j:');
  const who = p.subject.startsWith('u:') ? Number(p.subject.slice(2)) : data.myId;
  const projectId = byPerson ? '' : p.subject.slice(2);
  const now = useMemo(() => new Date(), [data.tasks]);

  const mine = useMemo(
    () => data.tasks.filter((t: Task) => (byPerson ? t.ownerIds.includes(who) : projectId === NO_PROJECT ? !t.project : t.project === projectId)),
    [data.tasks, p.subject, data.myId],
  );
  const st = useMemo(() => computeStats(mine, now), [mine]);
  const head = headline(st);
  const members = new Map(data.members.map((m) => [m.id, m.name]));
  const projects = new Map(data.config.projects.map((x) => [x.id, x.name]));

  // 状態は、対象の一式の並び順（流れの順）で出す
  const scheme = byPerson ? mergedScheme(data.config, []) : schemeOf(data.config, projectId === NO_PROJECT ? null : projectId);
  const statusRows = scheme.statuses.filter((s) => !s.closed)
    .map((s) => ({ key: s.id, label: s.name, value: st.byStatus.get(s.id) ?? 0 }))
    .filter((r) => r.value > 0);

  // 偏り: 人を見ているときはプロジェクト別、プロジェクトを見ているときは担当者別
  const groups = byPerson
    ? groupOpen(mine, now, (t) => [t.project ?? NO_PROJECT])
    : groupOpen(mine, now, (t) => (t.ownerIds.length ? t.ownerIds.map(String) : ['0']));
  const groupRows = groups.slice(0, 10).map((g) => ({
    key: g.key,
    label: byPerson ? (g.key === NO_PROJECT ? '（プロジェクトなし）' : projects.get(g.key) ?? g.key) : g.key === '0' ? '（担当者なし）' : members.get(Number(g.key)) ?? `#${g.key}`,
    value: g.open,
    note: [g.late ? `うち期限切れ ${g.late}` : '', g.hours ? `予定 ${fmtH(g.hours)}h` : ''].filter(Boolean).join('・') || undefined,
  }));

  const weekMax = Math.max(1, ...st.weeks.flatMap((w) => [w.added, w.done]));
  const added8 = st.weeks.reduce((s, w) => s + w.added, 0);
  const done8 = st.weeks.reduce((s, w) => s + w.done, 0);
  const pace = added8 === 0 && done8 === 0 ? '' : done8 >= added8
    ? `この 8 週間は、増えた ${added8} 件に対して ${done8} 件が完了。片付く速さが追いついています。`
    : `この 8 週間は、増えた ${added8} 件に対して完了は ${done8} 件。タスクが ${added8 - done8} 件たまっています。`;
  const diff = st.doneThisWeek - st.doneLastWeek;

  return (
    <div class="dash">
      <div class="dhead">
        <div class="tabs">
          <button class={byPerson ? 'on' : ''} onClick={() => p.onSubject('')}>人</button>
          <button class={byPerson ? '' : 'on'} disabled={data.config.projects.length === 0} onClick={() => p.onSubject(`j:${data.config.projects[0]?.id ?? NO_PROJECT}`)}>プロジェクト</button>
        </div>
        {byPerson ? (
          <select value={String(who)} onChange={(e) => p.onSubject(Number(e.currentTarget.value) === data.myId ? '' : `u:${e.currentTarget.value}`)}>
            <MemberOptions groups={groupMembers(data.members, data.departments, mergedScheme(data.config, []).depts)} label={(m) => `${m.name}${m.id === data.myId ? '（自分）' : ''}`} />
          </select>
        ) : (
          <select value={projectId} onChange={(e) => p.onSubject(`j:${e.currentTarget.value}`)}>
            {data.config.projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            <option value={NO_PROJECT}>（プロジェクトなし）</option>
          </select>
        )}
        <div class={`dsum ${head.tone}`}>{head.tone === 'bad' ? '⚠ ' : head.tone === 'warn' ? '◷ ' : '✓ '}{head.text}</div>
      </div>

      <div class="tiles">
        <Tile label="未完了" value={st.open} accent={BLUE} sub={st.hours ? `予定 ${fmtH(st.hours)} 時間分` : st.noDeadline ? `うち期限なし ${st.noDeadline} 件` : undefined} />
        <Tile label="期限切れ" icon="⚠" value={st.late} accent={st.late ? CRIT : GOOD} sub={st.late ? '期限を過ぎています' : '期限は守れています'} />
        <Tile label="今週が期限" icon="◷" value={st.thisWeek} accent={st.thisWeek ? WARN : '#ccc'} sub="日曜までに期限が来ます" />
        <Tile label={`${STALE_DAYS} 日以上動きなし`} icon="…" value={st.stale} accent="#999" sub="まだ必要か見直す候補" />
        <Tile label="今週の完了" icon="✓" value={st.doneThisWeek} accent={GOOD} sub={`先週は ${st.doneLastWeek} 件${diff === 0 ? '' : diff > 0 ? `（+${diff}）` : `（${diff}）`}`} />
      </div>

      <div class="dgrid">
        <section class="panel">
          <h3>先に見るタスク <small>期限切れ → 今週が期限 → 動きなし の順</small></h3>
          {st.attention.length === 0 && <div class="hint">いま急いで見るタスクはありません。</div>}
          <div class="alist">
            {st.attention.slice(0, 12).map((a) => {
              const r = REASON[a.reason];
              return (
                <button class="arow" key={a.task.id} onClick={() => p.onOpen(a.task.id)}>
                  <span class="abadge" style={{ borderColor: r.color }}><span style={{ color: r.color }}>{r.icon}</span> {r.label(a.days)}</span>
                  <span class="attl">{a.task.title}</span>
                  <span class="hint">{byPerson ? (a.task.project ? projects.get(a.task.project) ?? '' : '') : a.task.ownerIds.map((id) => members.get(id)).filter(Boolean).join('・') || '担当者なし'}</span>
                </button>
              );
            })}
          </div>
          {st.attention.length > 12 && <div class="hint">ほか {st.attention.length - 12} 件</div>}
        </section>

        <section class="panel">
          <h3>いま、どの状態に何件あるか</h3>
          <Bars rows={statusRows} empty="未完了のタスクはありません。" />
        </section>

        <section class="panel">
          <h3>増える速さと、片付く速さ <small>週ごと（月曜始まり）・直近 8 週</small></h3>
          <div class="legend"><span><i style={{ background: BLUE }} />増えた（追加）</span><span><i style={{ background: ORANGE }} />片付いた（完了）</span></div>
          <div class="weeks">
            {st.weeks.map((w) => (
              <div class="week" key={w.start} title={`${w.label} の週: 追加 ${w.added} 件・完了 ${w.done} 件`}>
                <div class="wb">
                  <span style={{ height: `${(w.added / weekMax) * 100}%`, background: BLUE }} />
                  <span style={{ height: `${(w.done / weekMax) * 100}%`, background: ORANGE }} />
                </div>
                <div class="wl">{w.label}</div>
                <div class="wn">{w.added} / {w.done}</div>
              </div>
            ))}
          </div>
          <div class="hint">{pace}{!p.closedLoaded && ' 完了済みを読み込み中…'}　数字は「追加 / 完了」。完了は最近の 500 件までを数えます。</div>
        </section>

        <section class="panel">
          <h3>{byPerson ? 'プロジェクトごとの未完了' : '担当者ごとの未完了'} <small>{byPerson ? 'どこに時間を使っているか' : '誰に偏っているか'}</small></h3>
          <Bars rows={groupRows} empty="未完了のタスクはありません。" />
        </section>
      </div>
    </div>
  );
}
