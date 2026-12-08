import { useState } from 'preact/hooks';
import { addDays, monthGrid, parseYmd, weekGrid, ymd } from '../model/dates';
import type { CalMode } from '../model/filter';
import type { Scheme, Task } from '../model/types';
import { byId, fmtH, type Actions, type Data } from './common';

const DOW = ['月', '火', '水', '木', '金', '土', '日'];
const MONTH_LIMIT = 4;

/** タスクを置く日。開始日と期限日の両方があればその間の毎日、片方だけならその日。 */
function daysOf(t: Task): { from: string; to: string } | null {
  const s = t.meta.start;
  const d = t.deadline;
  if (s && d) return s <= d ? { from: s, to: d } : { from: d, to: d };
  if (d) return { from: d, to: d };
  if (s) return { from: s, to: s };
  return null;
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
  const today = ymd(new Date());
  const base = parseYmd(p.date || today);
  const days = p.mode === 'month' ? monthGrid(base) : weekGrid(base);
  const statuses = byId(p.scheme.statuses);
  const placed = p.tasks.map((t) => ({ t, r: daysOf(t) }));
  const undated = placed.filter((x) => !x.r).length;

  const move = (n: number) => {
    const next = p.mode === 'month' ? new Date(base.getFullYear(), base.getMonth() + n, 1) : addDays(base, 7 * n);
    p.onNav(ymd(next), p.mode);
  };
  const label =
    p.mode === 'month'
      ? `${base.getFullYear()}年${base.getMonth() + 1}月`
      : `${ymd(days[0]).replace(/-/g, '/')} 〜 ${ymd(days[6]).slice(5).replace('-', '/')}`;

  const drop = (day: string, id: number) => {
    const t = p.tasks.find((x) => x.id === id);
    if (!t) return;
    // 期限日を落とした日にする。開始日があれば同じ日数だけずらす
    const anchor = t.deadline ?? t.meta.start;
    if (anchor === day) return;
    if (t.deadline) {
      const delta = Math.round((parseYmd(day).getTime() - parseYmd(t.deadline).getTime()) / 86400000);
      const start = t.meta.start ? ymd(addDays(parseYmd(t.meta.start), delta)) : undefined;
      void p.actions.update(id, { deadline: day, ...(start ? { meta: { start } } : {}) });
    } else {
      void p.actions.update(id, { meta: { start: day } });
    }
  };

  return (
    <div>
      <div class="calnav">
        <button class="btn" onClick={() => move(-1)}>‹</button>
        <button class="btn" onClick={() => p.onNav('', p.mode)}>今日</button>
        <button class="btn" onClick={() => move(1)}>›</button>
        <b>{label}</b>
        <div class="tabs">
          <button class={p.mode === 'month' ? 'on' : ''} onClick={() => p.onNav(p.date, 'month')}>月</button>
          <button class={p.mode === 'week' ? 'on' : ''} onClick={() => p.onNav(p.date, 'week')}>週</button>
        </div>
        <span class="grow" />
        {undated > 0 && <span class="hint">開始日も期限日も無いタスク {undated} 件は、カレンダーに出ません</span>}
      </div>
      <div class={`cal ${p.mode}`}>
        {DOW.map((d) => <div class="dow" key={d}>{d}</div>)}
        {days.map((d, i) => {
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
            p.mode === 'month' && d.getMonth() !== base.getMonth() ? 'out' : '',
            key === today ? 'today' : '',
            i % 7 === 5 ? 'sat' : i % 7 === 6 ? 'sun' : '',
            over === key ? 'over' : '',
          ].join(' ');
          return (
            <div
              key={key}
              class={cls}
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
                <span class="dn">{d.getDate() === 1 || i === 0 ? `${d.getMonth() + 1}/${d.getDate()}` : d.getDate()}</span>
                {hours > 0 && <span class="sum" title="この日の予定工数の合計">{fmtH(Math.round(hours * 10) / 10)}h</span>}
              </div>
              {list.slice(0, limit).map((t) => {
                const st = statuses.get(t.status);
                const edge = key === t.deadline || !t.deadline;
                return (
                  <div
                    key={t.id}
                    class={`chip${edge ? '' : ' mid'}${t.stockStatus === 'close' ? ' done' : ''}`}
                    style={{ borderLeftColor: st?.color }}
                    title={`${t.title}（${st?.name ?? ''}）`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer!.setData('text/plain', String(t.id));
                      e.dataTransfer!.effectAllowed = 'move';
                    }}
                    onClick={() => p.onOpen(t.id)}
                  >
                    <span class="t">{t.title}</span>
                  </div>
                );
              })}
              {list.length > limit && (
                <button class="more" onClick={() => setExpanded(key)}>ほか {list.length - limit} 件</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
