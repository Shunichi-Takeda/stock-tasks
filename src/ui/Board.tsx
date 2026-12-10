import { dueText } from '../model/dates';
import { useState, useMemo } from 'preact/hooks';
import { ymd } from '../model/dates';
import { planInsert, sortColumn, topRank } from '../model/order';
import { schemeOf } from '../model/scheme';
import { memberColor } from '../model/colors';
import type { Scheme, Task } from '../model/types';
import { Avatar, byId, fmtH, isLate, taskLinks, type Actions, type Data } from './common';

/** 期限を過ぎたカードの、右下からにじむ色（期限の赤い日付と同じ） */
const LATE_COLOR = '#c7254e';

// ドラッグ中のタスク（dragover では dataTransfer の中身を読めないので、ここに持つ）
let dragging = 0;
// ドラッグ中のカードの高さ。落とす先に、この高さの空きを作る
let dragH = 0;

/** 親子の表示用。親の件名と、子の数（完了／全体）。一覧に無い（完了済みで読み込んでいない）ものは数えない */
export interface Family { parentTitle: Map<number, string>; kids: Map<number, { all: number; done: number }> }
export function familyOf(tasks: Task[]): Family {
  const title = new Map(tasks.map((x) => [x.id, x.title]));
  const parentTitle = new Map<number, string>();
  const kids = new Map<number, { all: number; done: number }>();
  for (const x of tasks) {
    const pa = x.meta.parent;
    if (!pa) continue;
    parentTitle.set(x.id, title.get(pa) ?? `#${pa}`);
    const k = kids.get(pa) ?? { all: 0, done: 0 };
    k.all++;
    if (x.stockStatus === 'close') k.done++;
    kids.set(pa, k);
  }
  return { parentTitle, kids };
}

export function Card({ t, data, onOpen, mark, family }: { t: Task; data: Data; onOpen: (id: number) => void; mark?: 'before' | 'after'; family?: Family }) {
  const [drag, setDrag] = useState(false);
  const members = byId(data.members);
  const scheme = schemeOf(data.config, t.project);
  const f = data.config.fields;
  const prio = f.prio ? scheme.priorities.find((p) => p.id === t.meta.prio) : undefined;
  const proj = data.config.projects.find((p) => p.id === t.project);
  const dept = t.meta.dept != null ? data.departments.find((d) => d.id === t.meta.dept) : undefined;
  const cats = f.cats ? scheme.categories.filter((c) => (t.meta.cats ?? []).includes(c.id)) : [];
  const late = isLate(t, ymd(new Date()));
  const links = taskLinks(t);
  // 左の帯とアイコンは担当者の色（1 人目）。左下からにじむ色も担当者の色。期限を過ぎたら、右下（期限の日付のある隅）から赤をにじませる。
  // いちばん上の優先度（初めの設定では「高」）のタスクは、右上からもその優先度の色（赤）をにじませる
  const owner = t.ownerIds.length ? memberColor(t.ownerIds[0]) : undefined;
  const glow = (at: string, c: string) =>
    `radial-gradient(130% 150% at ${at}, color-mix(in srgb, ${c} 30%, transparent) 0%, color-mix(in srgb, ${c} 10%, transparent) 38%, transparent 70%)`;
  const top = prio && prio.id === scheme.priorities[0]?.id ? prio.color : undefined;
  const glows = [top && glow('100% 0%', top), late && glow('100% 100%', LATE_COLOR), owner && glow('0% 100%', owner)].filter(Boolean).join(', ');
  // 誰からの依頼か。自分で自分に作ったタスク（依頼者＝担当者）は、担当者だけを出す
  const requester = t.requesterId != null && !(t.ownerIds.length === 1 && t.ownerIds[0] === t.requesterId) ? members.get(t.requesterId) : undefined;
  return (
    <div
      class={`card${drag ? ' drag' : ''}${mark ? ` ins-${mark}` : ''}`}
      draggable
      style={{
        ...(owner ? { borderLeft: `5px solid ${owner}`, paddingLeft: '6px' } : {}),
        ...(glows ? { backgroundImage: glows } : {}),
      }}
      onDragStart={(e) => {
        e.dataTransfer!.setData('text/plain', String(t.id));
        e.dataTransfer!.effectAllowed = 'move';
        dragging = t.id;
        dragH = (e.currentTarget as HTMLElement).offsetHeight;
        // ドラッグの絵を撮り終えてから、元の場所のカードを畳む（すぐに畳むとドラッグが始まらない）
        setTimeout(() => dragging === t.id && setDrag(true), 0);
      }}
      onDragEnd={() => {
        dragging = 0;
        setDrag(false);
      }}
      onClick={() => onOpen(t.id)}
    >
      <div class="top">
        <span>{t.meta.src ?? `#${t.id}`}</span>
        {t.starred && <span class="star">★</span>}
        {t.repeating && <span title="繰り返しタスク">↻</span>}
        {links.note && <a class="jump" href={links.note} target="_blank" rel="noreferrer" draggable={false} title={`ノートを開く: ${t.stockTitle ?? ''}`} onClick={(e) => e.stopPropagation()}>📄</a>}
        {links.chat && <a class="jump" href={links.chat} target="_blank" rel="noreferrer" draggable={false} title="グループメッセージを開く" onClick={(e) => e.stopPropagation()}>💬</a>}
        <span class="grow" />
        {prio && <span class="prio" style={{ color: prio.color }} title={`優先度: ${prio.name}`}>{prio.name}</span>}
      </div>
      <div class="ttl">{t.title}</div>
      {family?.parentTitle.has(t.id) && <div class="fam" title="親タスク">↳ {family.parentTitle.get(t.id)}</div>}
      {family?.kids.has(t.id) && <div class="fam" title="子タスク（完了 / 全体）">子タスク {family.kids.get(t.id)!.done} / {family.kids.get(t.id)!.all}</div>}
      <div class="btm">
        {requester && <span class="req" title={`依頼者: ${requester.name}`}><Avatar m={requester} /><span class="arrow">▸</span></span>}
        {t.ownerIds.map((id) => <Avatar key={id} m={members.get(id)} />)}
        {dept && <span class="tag dept" title={`部署: ${dept.name}`}>{dept.name}</span>}
        {proj && <span class="tag proj" style={{ color: proj.color, borderColor: proj.color }} title={`プロジェクト: ${proj.name}`}>{proj.name}</span>}
        {cats.map((c) => <span key={c.id} class="tag" style={{ background: c.color }}>{c.name}</span>)}
        <span class="grow" />
        {f.est && t.meta.est != null && <span title="予定工数">{fmtH(t.meta.est)}h</span>}
        {t.deadline && <span class={`due${late ? ' late' : ''}`}>{late ? '🔥 ' : ''}{dueText(t.deadline, t.meta.due, new Date())}</span>}
      </div>
    </div>
  );
}

export function Board(p: { tasks: Task[]; scheme: Scheme; data: Data; actions: Actions; showClosed: boolean; onOpen: (id: number) => void }) {
  // ドラッグ中の差し込み位置（列と、その列の何番目の前か）
  const [over, setOver] = useState<{ col: string; index: number } | null>(null);
  const family = useMemo(() => familyOf(p.data.tasks), [p.data.tasks]);
  const cols = p.scheme.statuses.filter((s) => p.showClosed || !s.closed);
  // 完了を含めないときも、完了の列は落とし先（破線の枠）だけ出す。落とすと完了になり、ボードから消える
  const slots = p.showClosed ? [] : p.scheme.statuses.filter((s) => s.closed);
  const [overSlot, setOverSlot] = useState<string | null>(null);

  /** マウスの高さから、列の何番目に入れるかを決める。動かしているカード自身は数えない。 */
  const indexAt = (e: DragEvent, list: Task[], dragId: number): number => {
    const cards = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.card')];
    let index = 0;
    for (let i = 0; i < cards.length; i++) {
      if (list[i]?.id === dragId) continue;
      const r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) break;
      index++;
    }
    return index;
  };

  const drop = async (statusId: string, list: Task[], index: number, id: number) => {
    const t = p.tasks.find((x) => x.id === id);
    if (!t) return;
    const column = list.filter((x) => x.id !== id);
    const writes = planInsert(column, index, id);
    // 位置が変わらないなら何も書かない
    const now = list.findIndex((x) => x.id === id);
    if (t.status === statusId && now === index && writes.length === 1 && t.meta.rank != null) return;
    try {
      for (const w of writes) {
        await p.actions.update(w.id, w.id === id ? { status: statusId, meta: { rank: w.rank } } : { meta: { rank: w.rank } });
      }
    } catch {
      /* エラーは画面上部に出る */
    }
  };

  return (
    <div class="board" style={{ '--gap': `${dragH || 60}px` }}>
      {cols.map((s) => {
        const list = sortColumn(p.tasks.filter((t) => t.status === s.id));
        const hours = list.reduce((sum, t) => sum + (t.meta.est ?? 0), 0);
        const mark = over?.col === s.id ? over.index : -1;
        let shown = 0;
        const others = list.filter((t) => t.id !== dragging).length;
        return (
          <section
            key={s.id}
            class={`col${over?.col === s.id ? ' over' : ''}`}
            onDragEnter={(e) => e.preventDefault()}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer!.dropEffect = 'move';
              const index = indexAt(e, list, dragging);
              setOver((o) => (o && o.col === s.id && o.index === index ? o : { col: s.id, index }));
            }}
            onDragLeave={(e) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const index = indexAt(e, list, dragging);
              setOver(null);
              void drop(s.id, list, index, Number(e.dataTransfer!.getData('text/plain')));
            }}
          >
            <header>
              <span class="pill" style={{ background: s.color }}>{s.name}</span>
              <span class="n">{list.length}</span>
              {hours > 0 && <span class="h">予定 {fmtH(hours)}h</span>}
            </header>
            <div class={`cards${mark >= 0 && others === 0 ? ' ins-empty' : ''}`}>
              {list.map((t) => {
                // 差し込み位置は、要素を足さずに、カードの上下の余白で空きを作って示す
                // （ドラッグ中に要素を足すと、ブラウザが落とす先を見失う）
                let m: 'before' | 'after' | undefined;
                if (t.id !== dragging) {
                  if (shown === mark) m = 'before';
                  else if (shown === others - 1 && mark >= others) m = 'after';
                  shown++;
                }
                return <Card key={t.id} t={t} data={p.data} onOpen={p.onOpen} mark={m} family={family} />;
              })}
            </div>
          </section>
        );
      })}
      {slots.map((s) => (
        <section
          key={s.id}
          class={`col slotcol${overSlot === s.id ? ' over' : ''}`}
          onDragEnter={(e) => e.preventDefault()}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer!.dropEffect = 'move';
            if (overSlot !== s.id) setOverSlot(s.id);
          }}
          onDragLeave={(e) => {
            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOverSlot(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setOverSlot(null);
            const id = Number(e.dataTransfer!.getData('text/plain'));
            const t = p.tasks.find((x) => x.id === id);
            // 完了の列を開いたときに見失わないよう、列のいちばん上に置く
            if (t && t.status !== s.id) p.actions.update(id, { status: s.id, meta: { rank: topRank() } }).catch(() => {}); // エラーは画面上部に出る
          }}
        >
          <header>
            <span class="pill" style={{ background: s.color }}>{s.name}</span>
          </header>
          <div class="slot">ここに動かすと「{s.name}」になります<br /><span class="hint">（「完了を含める」で一覧を表示）</span></div>
        </section>
      ))}
    </div>
  );
}
