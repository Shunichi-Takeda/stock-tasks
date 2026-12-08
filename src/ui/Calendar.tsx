import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { WEEK_LAYOUTS, addDays, dueLabel, periodEnd, isWeekLayout, monthAnchor, pad, parseYmd, weekDays, weekGrid, weekMonth, ymd, type WeekLayout } from '../model/dates';
import type { CalMode } from '../model/filter';
import type { Scheme, Task } from '../model/types';
import { byId, fmtH, type Actions, type Data } from './common';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const MONTH_LIMIT = 4;
/** 自分用に選んだ週の並び（無ければプロジェクトの設定どおり） */
const LAYOUT_KEY = 'stock-tasks:cal-layout';
/** 月表示で、開いた月の前後に並べておく週の数と、端に近づいたときに足す週の数 */
const BEFORE = 8;
const AFTER = 26;
const STEP = 8;

/** タスクを置く日。開始日と期限日の両方があればその間の毎日、片方だけならその日。 */
function daysOf(t: Task): { from: string; to: string } | null {
  const s = t.meta.start;
  const d = t.deadline;
  if (s && d) return s <= d ? { from: s, to: d } : { from: d, to: d };
  if (d) return { from: d, to: d };
  if (s) return { from: s, to: s };
  return null;
}

/** 土日にしか置かれないタスク（平日のみの表示では出ない） */
function weekendOnly(r: { from: string; to: string }): boolean {
  for (let d = parseYmd(r.from), end = parseYmd(r.to), n = 0; d <= end; d = addDays(d, 1), n++) {
    if (n >= 2 || (d.getDay() !== 0 && d.getDay() !== 6)) return false;
  }
  return true;
}

export function Calendar(p: {
  scheme: Scheme;
  tasks: Task[];
  data: Data;
  actions: Actions;
  mode: CalMode;
  date: string;
  onNav: (date: string, mode: CalMode) => void;
  onOpen: (id: number) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [mine, setMine] = useState<WeekLayout | ''>(() => {
    const v = localStorage.getItem(LAYOUT_KEY);
    return isWeekLayout(v) ? v : '';
  });
  const projectLayout = p.scheme.cal ?? 'mon';
  const layout: WeekLayout = mine || projectLayout;
  const today = ymd(new Date());
  const base = parseYmd(p.date || today);
  const statuses = byId(p.scheme.statuses);
  const placed = p.tasks.map((t) => ({ t, r: daysOf(t) }));
  const undated = placed.filter((x) => !x.r).length;
  const hidden = layout === 'wd' ? placed.filter((x) => x.r && weekendOnly(x.r)).length : 0;

  // ── 月表示: 週を縦に並べてスクロールで行き来する。開いたときは base の月の最初の週をいちばん上に出す ──
  const anchor = ymd(monthAnchor(base, layout));
  const [jump, setJump] = useState(0);
  const jumpKey = `${anchor}|${layout}|${jump}`;
  const [range, setRange] = useState({ key: jumpKey, center: anchor, before: BEFORE, after: AFTER });
  const [cur, setCur] = useState(weekMonth(parseYmd(anchor), layout));
  const scroller = useRef<HTMLDivElement>(null);
  /** 次の描画の後でいちばん上に出す週 */
  const pending = useRef<string | null>(anchor);
  /** 上に週を足す前の高さ（足した分だけスクロール位置をずらして、見えている所を動かさない） */
  const grown = useRef<number | null>(null);
  if (range.key !== jumpKey) {
    // 月を移った・週の並びを変えた: その月を中心に並べ直す
    pending.current = anchor;
    setRange({ key: jumpKey, center: anchor, before: BEFORE, after: AFTER });
    setCur(weekMonth(parseYmd(anchor), layout));
  }
  const weeks = p.mode === 'month'
    ? Array.from({ length: range.before + range.after }, (_, i) => addDays(parseYmd(range.center), 7 * (i - range.before)))
    : [];

  const headH = () => scroller.current?.querySelector<HTMLElement>('.dow')?.offsetHeight ?? 0;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || p.mode !== 'month') return;
    if (grown.current != null) {
      el.scrollTop += el.scrollHeight - grown.current;
      grown.current = null;
    }
    if (pending.current) {
      const cell = el.querySelector<HTMLElement>(`[data-w="${pending.current}"]`);
      if (cell) {
        el.scrollTop = cell.offsetTop - headH();
        pending.current = null;
      }
    }
  });
  // 週表示から月表示に戻ったときも、その月を上に出す
  useEffect(() => {
    if (p.mode === 'month') {
      pending.current = anchor;
      setJump((n) => n + 1);
    }
  }, [p.mode]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el || p.mode !== 'month' || pending.current || grown.current != null) return;
    // いちばん上に見えている週の月を、見出しにする
    const top = el.scrollTop + headH() + 8;
    for (const m of el.querySelectorAll<HTMLElement>('[data-w]')) {
      if (m.offsetTop + m.offsetHeight > top) {
        if (m.dataset.m && m.dataset.m !== cur) setCur(m.dataset.m);
        break;
      }
    }
    // 端に近づいたら、週を足す
    if (el.scrollTop < 240) {
      grown.current = el.scrollHeight;
      setRange((r) => ({ ...r, before: r.before + STEP }));
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
      setRange((r) => ({ ...r, after: r.after + STEP }));
    }
  };

  const goMonth = (n: number) => {
    const [y, m] = cur.split('-').map(Number);
    p.onNav(ymd(new Date(y, m - 1 + n, 1)), p.mode);
    setJump((k) => k + 1);
  };
  const move = (n: number) => (p.mode === 'month' ? goMonth(n) : p.onNav(ymd(addDays(base, 7 * n)), p.mode));
  const goToday = () => {
    p.onNav('', p.mode);
    setJump((k) => k + 1);
  };
  /** 選んだ月・日へ移る。年を打っている途中（0002 年など）の値では動かさない */
  const pickDate = (v: string) => {
    if (!/^(19[7-9]\d|20\d\d|2100)-\d\d-\d\d$/.test(v)) return;
    p.onNav(v, p.mode);
    setJump((k) => k + 1);
  };
  const pickLayout = (v: string) => {
    const next = isWeekLayout(v) ? v : '';
    setMine(next);
    if (next) localStorage.setItem(LAYOUT_KEY, next);
    else localStorage.removeItem(LAYOUT_KEY);
  };

  const weekDaysNow = weekGrid(base, layout);
  const label =
    p.mode === 'month'
      ? `${Number(cur.slice(0, 4))}年${Number(cur.slice(5))}月`
      : `${ymd(weekDaysNow[0]).replace(/-/g, '/')} 〜 ${ymd(weekDaysNow.at(-1)!).slice(5).replace('-', '/')}`;
  const cols = layout === 'wd' ? 5 : 7;
  const dows = weekDaysNow.map((d) => DOW[d.getDay()]);

  const drop = (dropped: string, id: number) => {
    const t = p.tasks.find((x) => x.id === id);
    if (!t) return;
    // 「今週中」「今月中」のタスクは、落とした日の週・月の最後の日に合わせる
    const day = t.deadline && t.meta.due ? ymd(periodEnd(t.meta.due, parseYmd(dropped))) : dropped;
    // 期限日を落とした日にする。開始日があれば同じ日数だけずらす
    const anchorDay = t.deadline ?? t.meta.start;
    if (anchorDay === day) return;
    if (t.deadline) {
      const delta = Math.round((parseYmd(day).getTime() - parseYmd(t.deadline).getTime()) / 86400000);
      const start = t.meta.start ? ymd(addDays(parseYmd(t.meta.start), delta)) : undefined;
      void p.actions.update(id, { deadline: day, ...(start ? { meta: { start } } : {}) });
    } else {
      void p.actions.update(id, { meta: { start: day } });
    }
  };

  /** 1日分のマス。mark は週の先頭のマスに付ける目印（スクロール位置から月を求めるため）、first は月/日 の形で日付を出すか */
  const cell = (d: Date, mark: { w: string; m: string } | undefined, first: boolean) => {
          const key = ymd(d);
          const list = placed
            .filter((x) => x.r && x.r.from <= key && key <= x.r.to)
            .map((x) => x.t)
            .sort((a, b) => Number(a.stockStatus === 'close') - Number(b.stockStatus === 'close') || a.id - b.id);
          // 予定工数は、開始日〜期限日の日数で割って日ごとに積む
          const hours = list.reduce((sum, t) => {
            if (t.meta.est == null) return sum;
            const r = daysOf(t)!;
            const span = Math.round((parseYmd(r.to).getTime() - parseYmd(r.from).getTime()) / 86400000) + 1;
            return sum + t.meta.est / span;
          }, 0);
          const limit = p.mode === 'month' && expanded !== key ? MONTH_LIMIT : Infinity;
          const cls = [
            'day',
            p.mode === 'month' && `${d.getFullYear()}-${pad(d.getMonth() + 1)}` !== cur ? 'out' : '',
            key === today ? 'today' : '',
            d.getDay() === 6 ? 'sat' : d.getDay() === 0 ? 'sun' : '',
            over === key ? 'over' : '',
          ].join(' ');
          return (
            <div
              key={key}
              class={cls}
              data-w={mark?.w}
              data-m={mark?.m}
              onDragEnter={(e) => e.preventDefault()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver((o) => (o === key ? o : key));
              }}
              onDragLeave={() => setOver((o) => (o === key ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                drop(key, Number(e.dataTransfer!.getData('text/plain')));
              }}
            >
              <div class="hd">
                <span class="dn">{d.getDate() === 1 || first ? `${d.getMonth() + 1}/${d.getDate()}` : d.getDate()}</span>
                {hours > 0 && <span class="sum" title="この日の予定工数の合計">{fmtH(Math.round(hours * 10) / 10)}h</span>}
              </div>
              {list.slice(0, limit).map((t) => {
                const st = statuses.get(t.status);
                const edge = key === t.deadline || !t.deadline;
                // はっきり決まっていない期限（今週中・今月中）は、点線で描く
                const fuzzy = !!t.deadline && !!t.meta.due && key === t.deadline;
                return (
                  <div
                    key={t.id}
                    class={`chip${edge ? '' : ' mid'}${t.stockStatus === 'close' ? ' done' : ''}${fuzzy ? ' fz' : ''}`}
                    style={{ borderLeftColor: st?.color }}
                    title={`${t.title}（${st?.name ?? ''}${fuzzy ? `・${dueLabel(t.deadline!, t.meta.due!, new Date())}` : ''}）`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer!.setData('text/plain', String(t.id));
                      e.dataTransfer!.effectAllowed = 'move';
                    }}
                    onClick={() => p.onOpen(t.id)}
                  >
                    <span class="t">{fuzzy ? `〜${dueLabel(t.deadline!, t.meta.due!, new Date())}　` : ''}{t.title}</span>
                  </div>
                );
              })}
              {list.length > limit && (
                <button class="more" onClick={() => setExpanded(key)}>ほか {list.length - limit} 件</button>
              )}
            </div>
          );
  };

  return (
    <div class="calwrap">
      <div class="calnav">
        <button class="btn" title={p.mode === 'month' ? '前の月' : '前の週'} onClick={() => move(-1)}>‹</button>
        <button class="btn" onClick={goToday}>今日</button>
        <button class="btn" title={p.mode === 'month' ? '次の月' : '次の週'} onClick={() => move(1)}>›</button>
        {p.mode === 'month' ? (
          // 月をじかに選べる（年を打ち直せば、何年前・何年先へも 1 回で移れる）
          <input class="calpick" type="month" title="月を選んで移ります（年は打ち直せます）" value={cur} min="1970-01" max="2100-12" onChange={(e) => pickDate(`${e.currentTarget.value}-01`)} />
        ) : (
          <>
            <b>{label}</b>
            <input class="calpick small" type="date" title="日付を選ぶと、その週に移ります" value={ymd(base)} min="1970-01-01" max="2100-12-31" onChange={(e) => pickDate(e.currentTarget.value)} />
          </>
        )}
        <div class="tabs">
          <button class={p.mode === 'month' ? 'on' : ''} onClick={() => p.onNav(p.date, 'month')}>月</button>
          <button class={p.mode === 'week' ? 'on' : ''} onClick={() => p.onNav(p.date, 'week')}>週</button>
        </div>
        <select title="週の並び（自分用。プロジェクトの初期値は設定画面で決めます）" value={mine} onChange={(e) => pickLayout(e.currentTarget.value)}>
          <option value="">設定どおり（{WEEK_LAYOUTS.find(([v]) => v === projectLayout)![1]}）</option>
          {WEEK_LAYOUTS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
        {p.mode === 'month' && <span class="hint">上下にスクロールすると、前後の月に移ります</span>}
        <span class="grow" />
        <span class="hint">
          {[
            undated > 0 && `開始日も期限日も無いタスク ${undated} 件は、カレンダーに出ません`,
            hidden > 0 && `土日だけのタスク ${hidden} 件は、平日のみの表示では出ません`,
          ].filter(Boolean).join('　')}
        </span>
      </div>
      <div class="calscroll" ref={scroller} onScroll={onScroll}>
        <div class={`cal ${p.mode}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(120px, 1fr))` }}>
          {dows.map((d) => <div class="dow" key={d}>{d}</div>)}
          {p.mode === 'month'
            ? weeks.flatMap((w, wi) => {
                const wk = ymd(w);
                const m = weekMonth(w, layout);
                return weekDays(w, layout).map((d, i) => cell(d, i === 0 ? { w: wk, m } : undefined, wi === 0 && i === 0));
              })
            : weekDaysNow.map((d, i) => cell(d, undefined, i === 0))}
        </div>
      </div>
    </div>
  );
}
