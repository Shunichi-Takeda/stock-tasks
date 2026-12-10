import { render } from 'preact';
import { useState } from 'preact/hooks';
import { filterGroups, type NamedGroup } from '../model/chatGroups';
import type { ChatGroupHit, MessageHit } from '../stock/api';
import type { Member } from '../model/types';
import { SearchPick } from './Pick';

/** Stock 標準のタスク画面に差し込む「メッセージ」の欄が使うもの */
export interface MessageCtx {
  teamDomain: string;
  chatGroups(): Promise<ChatGroupHit[]>;
  searchMessages(q: string, page: number): Promise<MessageHit[]>;
  people(): Promise<{ members: Member[]; myId: number }>;
  fetchChat(id: number): Promise<{ id: number; chatGroupId: number; text: string }>;
}

export interface ChatLink {
  group: number;
  msg?: number;
  text?: string;
}

export const MESSAGE_CSS = `
:host { display: block; }
.row { display: flex; align-items: flex-start; gap: 0; font-size: 14px; color: #333; }
.lbl { flex: none; color: #777; padding: 0 10px 0 5px; font-size: 15px; line-height: 28px; }
.body { flex: 1; min-width: 0; }
.chosen { display: flex; gap: 10px; align-items: center; min-height: 28px; flex-wrap: wrap; }
.chosen a { color: #337ab7; text-decoration: none; }
.none { color: #999; }
.link { border: 0; background: none; color: #337ab7; cursor: pointer; padding: 0; font: inherit; font-size: 13px; }
.pick { margin-top: 2px; }
.pickbar { display: flex; gap: 6px; }
.pickbar input { flex: 1; border: 1px solid #ccc; border-radius: 4px; padding: 3px 6px; font: inherit; font-size: 13px; }
.picklist { border: 1px solid #ddd; border-radius: 4px; margin-top: 4px; max-height: 190px; overflow-y: auto; background: #fff; }
.pickrow { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid #eee; background: #fff; padding: 5px 8px; cursor: pointer; line-height: 1.4; font: inherit; font-size: 13px; }
.pickrow:hover { background: #eef4fb; }
.hint { color: #999; font-size: 12px; }
.tag { display: inline-block; color: #fff; border-radius: 3px; padding: 0 5px; font-size: 11px; }
.err { color: #c00; font-size: 12px; }
button { font: inherit; }
`;

function MessageRow(p: { ctx: MessageCtx; value: ChatLink | null; onChange: (v: ChatLink | null) => void }) {
  const [chat, setChat] = useState<ChatLink | null>(p.value);
  const [edit, setEdit] = useState(false);
  const [groups, setGroups] = useState<ChatGroupHit[]>([]);
  const [people, setPeople] = useState<{ members: Member[]; myId: number }>({ members: [], myId: 0 });
  const set = (v: ChatLink | null) => {
    setChat(v);
    setEdit(false);
    p.onChange(v);
  };
  // メッセージグループの一覧とメンバーは、欄に入ったときに 1 回だけ読む
  const load = () => {
    if (!groups.length) void p.ctx.chatGroups().then(setGroups).catch(() => {});
    if (!people.members.length) void p.ctx.people().then(setPeople).catch(() => {});
  };
  const name = (id: number) => people.members.find((m) => m.id === id)?.name ?? '';
  const url = chat ? `/teams/${p.ctx.teamDomain}/chat-groups/${chat.group}/chats` : '';
  return (
    <div class="row">
      <label class="lbl">メッセージ：</label>
      <div class="body">
        {chat ? (
          <div class="chosen">
            <a href={url} target="_blank" rel="noreferrer">{chat.msg && chat.text ? `「${chat.text}」` : chat.text || 'メッセージを開く'} ↗</a>
            {!edit && <button type="button" class="link" onClick={() => setEdit(true)}>変更</button>}
            <button type="button" class="link" onClick={() => set(null)}>外す</button>
          </div>
        ) : (
          !edit && (
            <div class="chosen">
              <span class="none">-</span>
              <button type="button" class="link" onClick={() => setEdit(true)}>設定</button>
            </div>
          )
        )}
        {edit && (
          <SearchPick<MessageHit | NamedGroup>
            placeholder="メッセージグループの名前か、本文の言葉で探す"
            delay={800}
            min={2}
            onFocus={load}
            instant={(q) => filterGroups(groups, q, people.members, people.myId)}
            search={(q, page) => p.ctx.searchMessages(q, page)}
            more="さらに前の 1 か月を探す"
            onPick={(m) =>
              set('chatGroupId' in m
                ? { group: m.chatGroupId, msg: m.id, text: m.text.replace(/\s+/g, ' ').slice(0, 40) }
                : { group: m.id, text: m.name.slice(0, 40) })
            }
            row={(m) =>
              'chatGroupId' in m ? (
                <>
                  <span class="hint">{m.createdAt.slice(0, 10)}　{m.groupName}　{name(m.userId)}</span>
                  <br />
                  {m.text.replace(/\s+/g, ' ').slice(0, 90)}
                </>
              ) : (
                <>
                  <span class="tag" style={{ background: '#5d5a79' }}>グループ</span> {m.name} <span class="hint">（グループだけを結び付ける）</span>
                </>
              )
            }
          />
        )}
      </div>
    </div>
  );
}

/** 影の中に「メッセージ」の欄を描く。key が変わったら（備考を読み直したとき）、選んだものを入れ直す */
export function renderMessageRow(root: ShadowRoot, key: string, ctx: MessageCtx, value: ChatLink | null, onChange: (v: ChatLink | null) => void) {
  let mount = root.getElementById('msg');
  if (!mount) {
    root.innerHTML = `<style>${MESSAGE_CSS}</style><div id="msg"></div>`;
    mount = root.getElementById('msg')!;
  }
  render(<MessageRow key={key} ctx={ctx} value={value} onChange={onChange} />, mount);
}
