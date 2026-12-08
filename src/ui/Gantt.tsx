import { useMemo, useRef, useState } from 'preact/hooks';
import { addDays, dueLabel, isWeekLayout, parseYmd, periodEnd, weekStart, ymd, type WeekLayout } from '../model/dates';
import { extent, ganttRows, type Bar, type GanttBy, type GanttRow } from '../model/gantt';
import { orderMembers } from '../model/members';
import type { Scheme, Task } from '../model/types';
import { byId, type Actions, type Data } from './common';

/**
 * ガント。目的は3つだけ: 間に合うか、どこが遅れているか、誰に・いつ重なっているか。
 * - いまある開始日・期限日・親子だけで描く（ガントのための入力は増やさない）
 * - 棒をじかに動かす（ずらす・端を引く）。親をずらすと子も同じ日数だけ動く
 * - 依存の線は持たない（手入れが重くなる主因なので）
 */
type Scale = 'w' | 'm' | 'q';
const DAY_W: Record<Scale, number> = { w: 44, m: 20, q: 8 };
/** 表示する週の数と、「‹」「›」で動く週の数 */
const WEEKS: Record<Scale, number> = { w: 6, m: 14, q: 40 };
const STEP: Record<Scale, number> = { w: 2, m: 4, q: 12 };
const LEFT = 280;
const ROW = 30;
const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const LAYOUT_KEY = 'stock-tasks:cal-layout';
const TRAY_LIMIT = 60;

type Mode = 'move' | 'l' | 'r';
interface Drag { id: number; mode: Mode; x: number; delta: number; moved: boolean }

const diffDays = (a: string, b: string) => Math.round((parseYmd(a).getTime() - parseYmd(b).getTime()) / 86400000);
const shift = (d: string, n: number) => ymd(addDays(parseYmd(d), n));

export function Gantt(p: {
  scheme: Scheme;
  tasks: Task[];
  data: Data;
  actions: Actions;
  by: GanttBy;
  scale: Scale;
  date: string;
  onNav: (patch: { date?: string; gBy?: GanttBy; gScale?: Scale }) => void;
  onOpen: (id: number) => void;
}) {
  const now = new Date();
  const today = ymd(now);
  const W = DAY_W[p.scale];
  // 土日を出すかどうかは、カレンダーの週の並びに合わせる（平日のみなら、土日の列を出さない）
  const stored = localStorage.getItem(LAYOUT_KEY);
  const layout: WeekLayout = isWeekLayout(stored) ? stored : p.scheme.cal ?? 'mon';
  const weekdaysOnly = layout === 'wd';

  // 表示する日。基準の日（無ければ今日）の1週間前の月曜から
  const base = parseYmd(p.date || today);
  const days = useMemo(() => {
    const start = addDays(weekStart(base), -7);
    const out: Date[] = [];
    for (let i = 0; i < WEEKS[p.scale] * 7; i++) {
      const d = addDays(start, i);
      if (!weekdaysOnly || (d.getDay() !== 0 && d.getDay() !== 6)) out.push(d);
    }
    return out;
  }, [p.date, p.scale, weekdaysOnly, today]);
  const keys = useMemo(() => days.map(ymd), [days]);
  /** その日以降で最初に出ている列（無ければ列の数） */
  const lb = (d: string) => {
    let lo = 0, hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid] < d) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  /** その日以前で最後に出ている列（無ければ -1） */
  const ub = (d: string) => lb(shift(d, 1)) - 1;
  /** 期間を、列の左端と幅（px）にする。表示の外なら null */
  const span = (from: string, to: string): { left: number; width: number } | null => {
    const a = lb(from);
    const b = ub(to);
    return b < a ? null : { left: a * W, width: (b - a + 1) * W };
  };

  const members = useMemo(() => orderMembers(p.data.members, p.data.departments, p.scheme.depts), [p.data.members, p.data.departments, p.scheme]);
  const { rows, undated } = useMemo(() => ganttRows(p.tasks, p.data.config, members, p.by, today), [p.tasks, p.data.config, members, p.by, today]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const shown = rows.filter((r) => r.kind === 'group' || !closed.has(r.group));
  const lateCount = rows.filter((r) => r.kind === 'task' && r.bar.late).length;
  const statuses = byId(p.scheme.statuses);
  const names = new Map(p.data.members.map((m) => [m.id, m.name]));
  const depts = new Map(p.data.departments.map((d) => [d.id, d.name]));
  const projects = byId(p.data.config.projects);

  // ── 棒をじかに動かす ──
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const snapDue = (t: Task, d: string) => (t.meta.due ? ymd(periodEnd(t.meta.due, parseYmd(d))) : d);
  /** 列を n 個ずらした日付が、もとの日から暦で何日ずれるか */
  const calDelta = (d: string, n: number, end: boolean) => {
    const i = end ? ub(d) : lb(d);
    if (i < 0 || i >= keys.length) return n; // 表示の外にある端は、そのまま日数でずらす
    const j = Math.max(0, Math.min(keys.length - 1, i + n));
    return diffDays(keys[j], keys[i]);
  };
  const commit = (t: Task, mode: Mode, n: number) => {
    const s = t.meta.start;
    const d = t.deadline;
    if (mode === 'move') {
      const by = calDelta(s ?? d!, n, false);
      if (!by) return;
      const moveOne = (x: Task) => {
        const start = x.meta.start ? shift(x.meta.start, by) : undefined;
        const deadline = x.deadline ? snapDue(x, shift(x.deadline, by)) : undefined;
        void p.actions.update(x.id, { ...(deadline ? { deadline } : {}), ...(start ? { meta: { start } } : {}) });
      };
      moveOne(t);
      // 親をずらしたら、日付のある子も同じ日数だけずらす
      for (const c of p.tasks) if (c.meta.parent === t.id && (c.meta.start || c.deadline)) moveOne(c);
    } else if (mode === 'l' && s) {
      const start = shift(s, calDelta(s, n, false));
      if (start !== s && (!d || start <= d)) void p.actions.update(t.id, { meta: { start } });
    } else if (mode === 'r' && d) {
      const deadline = snapDue(t, shift(d, calDelta(d, n, true)));
      if (deadline !== d && (!s || s <= deadline)) void p.actions.update(t.id, { deadline });
    }
  };
  const begin = (e: PointerEvent, id: number, mode: Mode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { id, mode, x: e.clientX, delta: 0, moved: false };
    setDrag(dragRef.current);
  };
  const moveTo = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x) / W);
    const moved = d.moved || Math.abs(e.clientX - d.x) > 3;
    if (delta !== d.delta || moved !== d.moved) {
      dragRef.current = { ...d, delta, moved };
      setDrag(dragRef.current);
    }
  };
  const end = (t: Task) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) p.onOpen(t.id);
    else if (d.delta) commit(t, d.mode, d.delta);
  };

  // ── 「日付なし」のタスクを、チャートに落として期限日を入れる ──
  const inner = useRef<HTMLDivElement>(null);
  const dropUndated = (e: DragEvent) => {
    e.preventDefault();
    const id = Number(e.dataTransfer?.getData('text/plain'));
    const box = inner.current?.getBoundingClientRect();
    if (!id || !box) return;
    const i = Math.floor((e.clientX - box.left - LEFT) / W);
    if (i >= 0 && i < keys.length) void p.actions.update(id, { deadline: keys[i] });
  };

  // ── 見出し（月・週・日） ──
  const months: { label: string; n: number }[] = [];
  const weeks: { label: string; n: number }[] = [];
  days.forEach((d, i) => {
    const m = `${d.getFullYear()}年${d.getMonth() + 1}月`;
    if (months.at(-1)?.label === m) months.at(-1)!.n++;
    else months.push({ label: m, n: 1 });
    const first = i === 0 || d.getDay() === 1;
    if (first) weeks.push({ label: `${d.getMonth() + 1}/${d.getDate()}`, n: 1 });
    else weeks.at(-1)!.n++;
  });
  const width = keys.length * W;
  const todayAt = keys.includes(today) ? lb(today) * W : null;
  const headH = p.scale === 'w' ? 66 : 44;

  const bar = (r: Extract<GanttRow, { kind: 'task' }>) => {
    const { task: t, bar: b } = r;
    const color = b.done ? '#bbb' : statuses.get(t.status)?.color ?? '#4488c5';
    const ex = extent(b);
    const whole = span(ex.from, ex.to);
    const late = b.late && span(b.late.from, b.late.to);
    const d = drag?.id === t.id ? drag : null;
    const dl = d && d.mode !== 'r' ? d.delta * W : 0;
    const dw = d ? (d.mode === 'l' ? -d.delta * W : d.mode === 'r' ? d.delta * W : 0) : 0;
    const label = t.deadline && t.meta.due ? dueLabel(t.deadline, t.meta.due, now) : '';
    const tip = `${t.title}\n${t.meta.start ? `${t.meta.start.slice(5).replace('-', '/')} 〜 ` : ''}${t.deadline ? label || t.deadline.slice(5).replace('-', '/') : ''}${b.late ? `（${diffDays(today, t.deadline!)} 日遅れ）` : ''}`;
    // 点線の部分（この期間のどこかまでに）の幅。棒の右側に寄せる
    const fz = b.fuzzy && span(b.fuzzy.from, b.fuzzy.to);
    return (
      <>
        {late && !d && <div class="glate" style={{ left: `${late.left}px`, width: `${late.width}px` }} title={tip} />}
        {!whole && keys.length > 0 && (
          // 表示の外にある棒は、どちら側にあるかを出す（押すと、そこへ移る）
          <button
            class={`goff ${ex.to < keys[0] ? 'l' : 'r'}`}
            title="押すと、この日付の所へ移ります"
            onClick={() => p.onNav({ date: ex.from })}
          >
            {ex.to < keys[0] ? `‹ ${ex.to.slice(5).replace('-', '/')}` : `${ex.from.slice(5).replace('-', '/')} ›`}
          </button>
        )}
        {whole && (
          <div
            class={`gbar${b.milestone ? ' ms' : ''}${d?.moved ? ' drag' : ''}`}
            style={{ left: `${whole.left + dl}px`, width: `${Math.max(W, whole.width + dw)}px` }}
            title={tip}
            onPointerDown={(e) => begin(e, t.id, 'move')}
            onPointerMove={moveTo}
            onPointerUp={() => end(t)}
            onPointerCancel={() => { dragRef.current = null; setDrag(null); }}
          >
            {b.milestone ? (
              <span class="gdia" style={{ background: color }} />
            ) : (
              <>
                {b.solid && <span class="gsolid" style={{ background: color, right: fz ? `${fz.width}px` : 0, borderRadius: fz ? '4px 0 0 4px' : undefined }} />}
                {fz && <span class="gfuzzy" style={{ borderColor: color, color, width: b.solid ? `${fz.width}px` : '100%', borderRadius: b.solid ? '0 4px 4px 0' : undefined }}>{label}</span>}
                {t.meta.start && !b.done && <span class="gh l" onPointerDown={(e) => begin(e, t.id, 'l')} />}
                {t.deadline && !b.done && <span class="gh r" onPointerDown={(e) => begin(e, t.id, 'r')} />}
              </>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <div class="gwrap">
      <div class="calnav">
        <button class="btn" title="前へ" onClick={() => p.onNav({ date: ymd(addDays(base, -7 * STEP[p.scale])) })}>‹</button>
        <button class="btn" onClick={() => p.onNav({ date: '' })}>今日</button>
        <button class="btn" title="先へ" onClick={() => p.onNav({ date: ymd(addDays(base, 7 * STEP[p.scale])) })}>›</button>
        <span class="hint">幅</span>
        <div class="tabs">
          {([['w', '週'], ['m', '月'], ['q', '3 か月']] as [Scale, string][]).map(([v, name]) => (
            <button key={v} class={p.scale === v ? 'on' : ''} onClick={() => p.onNav({ gScale: v })}>{name}</button>
          ))}
        </div>
        <span class="hint">まとめ方</span>
        <div class="tabs">
          <button class={p.by === 'proj' ? 'on' : ''} onClick={() => p.onNav({ gBy: 'proj' })}>プロジェクト</button>
          <button class={p.by === 'owner' ? 'on' : ''} title="人ごとに並べて、誰に・いつ重なっているかを見ます" onClick={() => p.onNav({ gBy: 'owner' })}>担当者</button>
        </div>
        <span class={`ghl ${lateCount ? 'late' : 'ok'}`}>
          {lateCount ? `⚠ 期限を過ぎたタスクが ${lateCount} 件あります。赤い部分が、遅れている日数です。` : '✓ 期限を過ぎたタスクはありません。'}
        </span>
        <span class="grow" />
        <span class="hint">棒はドラッグで動かせます（端を引くと、開始日・期限日だけ変わります）</span>
      </div>

      <div class="gscroll" onDragOver={(e) => e.preventDefault()} onDrop={dropUndated}>
        <div class="ginner" ref={inner} style={{ width: `${LEFT + width}px` }}>
          {/* 土日の列と、今日の線 */}
          {days.map((d, i) => (d.getDay() === 0 || d.getDay() === 6) && <div key={keys[i]} class="gweekend" style={{ left: `${LEFT + i * W}px`, width: `${W}px`, top: `${headH}px` }} />)}
          {todayAt != null && <div class="gtoday" style={{ left: `${LEFT + todayAt + W / 2 - 1}px`, top: `${headH}px` }} />}

          <div class="ghead" style={{ height: `${headH}px` }}>
            <div class="gl">{shown.filter((r) => r.kind === 'task').length} 件</div>
            <div class="gdates">
              {todayAt != null && p.scale !== 'w' && <span class="gnow" style={{ left: `${todayAt + W / 2}px` }}>今日</span>}
              <div class="gcells">{months.map((m, i) => <span key={i} style={{ width: `${m.n * W}px` }}>{m.n * W >= 70 ? m.label : ''}</span>)}</div>
              <div class="gcells">{weeks.map((w, i) => <span key={i} style={{ width: `${w.n * W}px` }}>{w.n * W >= 30 ? w.label : ''}</span>)}</div>
              {p.scale === 'w' && (
                <div class="gcells">{days.map((d, i) => <span key={keys[i]} class={keys[i] === today ? 'now' : ''} style={{ width: `${W}px` }}>{d.getDate()} {DOW[d.getDay()]}</span>)}</div>
              )}
            </div>
          </div>

          {shown.length === 0 && <div class="msg">日付のあるタスクがありません。開始日か期限日を入れると、ここに出ます。</div>}
          {shown.map((r) =>
            r.kind === 'group' ? (
              <div class="grow-g" key={`g:${r.key}`} style={{ height: `${ROW}px` }}>
                <div class="gl" onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })}>
                  <span class="tw">{closed.has(r.key) ? '▸' : '▾'}</span>
                  {r.color && <span class="dot" style={{ background: r.color }} />}
                  <b>{r.label}</b>
                  <span class="hint">　{r.count} 件{r.late > 0 && <span class="glatetxt">・遅れ {r.late} 件</span>}</span>
                </div>
              </div>
            ) : (
              <div class="grow-t" key={r.task.id} style={{ height: `${ROW}px` }}>
                <div class={`gl${r.depth ? ' child' : ''}${r.bar.done ? ' done' : ''}`} onClick={() => p.onOpen(r.task.id)} title={r.task.title}>
                  <span class="gtitle">{r.bar.done ? '✓ ' : ''}{r.task.title}</span>
                  <span class="gsub">
                    {[
                      p.by === 'proj'
                        ? r.task.ownerIds.map((id) => names.get(id)?.split(/\s/)[0]).filter(Boolean).join('・')
                        : r.task.project ? projects.get(r.task.project)?.name : '',
                      r.task.meta.dept != null ? depts.get(r.task.meta.dept) : '',
                    ].filter(Boolean).join('・')}
                  </span>
                </div>
                <div class="gt" style={{ width: `${width}px` }}>{bar(r)}</div>
              </div>
            ),
          )}
        </div>
      </div>

      {undated.length > 0 && (
        <div class="gtray">
          <span class="hint">日付なし {undated.length} 件（チャートの日付の所へドラッグすると、期限日が入ります）</span>
          <div class="gchips">
            {undated.slice(0, TRAY_LIMIT).map((t) => (
              <span
                key={t.id}
                class="gchip"
                draggable
                onDragStart={(e) => { e.dataTransfer!.setData('text/plain', String(t.id)); e.dataTransfer!.effectAllowed = 'move'; }}
                onClick={() => p.onOpen(t.id)}
                title={t.title}
              >
                {t.title}
              </span>
            ))}
            {undated.length > TRAY_LIMIT && <span class="hint">ほか {undated.length - TRAY_LIMIT} 件</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export type { Bar };
