import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { memberColor } from '../model/colors';
import type { MemberGroup } from '../model/members';
import type { Config, Department, Folder, Member, Task, TaskMeta } from '../model/types';
import type { ChatGroupHit, MessageHit, NoteHit } from '../stock/api';

export interface TaskPatch {
  title?: string;
  note?: string;
  deadline?: string | null;
  ownerIds?: number[];
  /** 依頼者（誰からの依頼か） */
  requesterId?: number;
  /** 独自ステータスの id */
  status?: string;
  meta?: Partial<TaskMeta>;
  /** 紐づけるノートの id（付け替え。外すことはできない） */
  stockId?: number;
}

export interface NewTask {
  title: string;
  note: string;
  deadline: string | null;
  ownerIds: number[];
  /** 依頼者。無ければ自分 */
  requesterId?: number;
  status: string;
  meta: TaskMeta;
  stockId: number | null;
}

export interface Data {
  myId: number;
  members: Member[];
  departments: Department[];
  folders: Folder[];
  config: Config;
  tasks: Task[];
}

export interface Actions {
  /** base は、編集画面を開いたときのタスク。渡すと、そこから変えた項目だけを書く（他の人の変更を巻き戻さない） */
  update(id: number, patch: TaskPatch, base?: Task): Promise<void>;
  create(t: NewTask): Promise<void>;
  /** base は、設定画面を開いたときの設定。渡すと、そこから変えた所だけを書く */
  saveConfig(c: Config, base?: Config): Promise<void>;
  reload(): Promise<void>;
  /** ノートを題名で探す */
  searchNotes(q: string): Promise<NoteHit[]>;
  /** ノートに付いていないメッセージを本文で探す（page 0 が直近1か月） */
  searchMessages(q: string, page: number): Promise<MessageHit[]>;
  /** 自分が入っているメッセージグループの一覧（1 回だけ読んで覚えておく） */
  chatGroups(): Promise<ChatGroupHit[]>;
}

/** タスクから開ける先（ノート、無ければ関連のグループメッセージ）。チームは今の URL から取る */
export function taskLinks(t: Task): { note: string | null; chat: string | null } {
  const team = location.pathname.match(/^\/teams\/([^/]+)/)?.[1];
  if (!team) return { note: null, chat: null };
  return {
    note: t.stockId ? `/teams/${team}/dashboard/${t.groupId ?? 'all'}/stocks/${t.stockId}/edit` : null,
    chat: t.meta.chat ? `/teams/${team}/chat-groups/${t.meta.chat}/chats` : null,
  };
}

export function Avatar({ m }: { m: Member | undefined }) {
  if (!m) return null;
  return (
    <span class="av" title={m.name} style={m.avatarUrl ? { backgroundImage: `url(${m.avatarUrl})`, boxShadow: `0 0 0 2px ${memberColor(m.id)}` } : { backgroundColor: memberColor(m.id) }}>
      {m.avatarUrl ? '' : m.name.slice(0, 1)}
    </span>
  );
}

export function Modal(p: { title: string; onClose: () => void; children: ComponentChildren; footer?: ComponentChildren }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div class="veil" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div class="modal">
        <header>
          <span class="grow">{p.title}</span>
          <button class="x" onClick={p.onClose} aria-label="閉じる">×</button>
        </header>
        <div class="body">{p.children}</div>
        {p.footer && <footer>{p.footer}</footer>}
      </div>
    </div>
  );
}

/** 複数選択の絞り込み。選んでいなければ「すべて」。 */
export function MultiSelect<T extends string | number>(p: {
  label: string;
  options: { value: T; label: string }[];
  value: T[];
  onChange: (v: T[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: Event) => {
      if (ref.current && !e.composedPath().includes(ref.current)) setOpen(false);
    };
    window.addEventListener('mousedown', h, true);
    return () => window.removeEventListener('mousedown', h, true);
  }, [open]);
  const names = p.options.filter((o) => p.value.includes(o.value)).map((o) => o.label);
  return (
    <div class="sel" ref={ref}>
      <button class={p.value.length ? 'active' : ''} onClick={() => setOpen(!open)}>
        {p.label}: {names.length ? names.join('、') : 'すべて'}
      </button>
      {open && (
        <div class="pop">
          {p.options.map((o) => (
            <label key={o.value}>
              <input
                type="checkbox"
                checked={p.value.includes(o.value)}
                onChange={() =>
                  p.onChange(p.value.includes(o.value) ? p.value.filter((v) => v !== o.value) : [...p.value, o.value])
                }
              />
              {o.label}
            </label>
          ))}
          {p.options.length === 0 && <div class="item hint">選択肢がありません</div>}
        </div>
      )}
    </div>
  );
}

export const byId = <T extends { id: string | number }>(xs: T[]) => new Map(xs.map((x) => [x.id, x] as const));

export function isLate(t: Task, today: string): boolean {
  return t.stockStatus === 'open' && !!t.deadline && t.deadline < today;
}

export const fmtH = (h: number) => (Math.round(h * 100) / 100).toString();

/** 人を選ぶ <select> の中身。部署で分けているときは、部署ごとの見出し（optgroup）を付ける。 */
export function MemberOptions(p: { groups: MemberGroup[]; label?: (m: Member) => string }) {
  const opt = (m: Member) => <option key={m.id} value={String(m.id)}>{p.label ? p.label(m) : m.name}</option>;
  return (
    <>
      {p.groups.map((g) => (g.label ? <optgroup key={g.id ?? 'rest'} label={g.label}>{g.members.map(opt)}</optgroup> : g.members.map(opt)))}
    </>
  );
}
