import { MarkdownEditor } from './MarkdownEditor';
import { SearchPick } from './Pick';
import { filterGroups, type NamedGroup } from '../model/chatGroups';
import type { ChatGroupHit, MessageHit, NoteHit } from '../stock/api';
import { useState } from 'preact/hooks';
import { resolveStatus } from '../model/meta';
import { addDays, dueLabel, periodEnd, ymd, type DuePrecision } from '../model/dates';
import { defaultPrio, schemeOf } from '../model/scheme';
import type { Task } from '../model/types';
import { groupMembers } from '../model/members';
import { Avatar, MemberOptions, Modal, type Actions, type Data } from './common';

/** タスクの編集と新規作成。task が null なら新規。 */
const MD_KEY = 'stock-tasks:note-md';
const DUE_CHOICES: [string, string][] = [['w0', '今週中'], ['w1', '来週中'], ['m0', '今月中'], ['m1', '来月中']];
/** 選択肢（w0・w1・m0・m1）が指す期間の中の1日 */
function dueBase(v: string): Date {
  const now = new Date();
  if (v[0] === 'm') return new Date(now.getFullYear(), now.getMonth() + Number(v[1]), 1);
  // 土日に「今週中」を選んだら、次の金曜
  return addDays(periodEnd('w', now), 7 * Number(v[1]));
}

export function TaskDialog(p: {
  task: Task | null; defaultProject?: string; defaultParent?: number; data: Data; actions: Actions; teamDomain: string;
  onClose: () => void; onOpen?: (id: number) => void; onAddChild?: (parentId: number) => void;
}) {
  const t = p.task;
  const cfg = p.data.config;
  const tasksById = new Map(p.data.tasks.map((x) => [x.id, x]));
  const [title, setTitle] = useState(t?.title ?? '');
  const [note, setNote] = useState(t?.note ?? '');
  const f = cfg.fields;
  const [status, setStatus] = useState(t?.status ?? schemeOf(cfg, p.defaultProject || null).statuses[0].id);
  const [deadline, setDeadline] = useState(t?.deadline ?? '');
  // 期限日の粗さ（''＝その日）。「今週中」「今月中」は、その期間の最後の日を期限日に入れる
  const [due, setDue] = useState<DuePrecision | ''>(t?.deadline ? t.meta.due ?? '' : '');
  const dueChoice = !due || !deadline ? 'd' : DUE_CHOICES.find(([v]) => v[0] === due && ymd(periodEnd(due, dueBase(v))) === deadline)?.[0] ?? 'keep';
  const pickDue = (v: string) => {
    if (v === 'keep') return;
    if (v === 'd') return setDue('');
    const prec = v[0] as DuePrecision;
    setDue(prec);
    setDeadline(ymd(periodEnd(prec, dueBase(v))));
  };
  // 新しいタスクの開始日は、今日を入れておく（要らなければ消せる）
  const [start, setStart] = useState(t ? t.meta.start ?? '' : ymd(new Date()));
  const [est, setEst] = useState(t?.meta.est != null ? String(t.meta.est) : '');
  // 新しいタスクの優先度は「中」を入れておく
  const [prio, setPrio] = useState(t ? t.meta.prio ?? '' : defaultPrio(schemeOf(cfg, p.defaultProject ?? null)));
  const [proj, setProj] = useState(t ? t.project ?? '' : p.defaultProject ?? '');
  const [cats, setCats] = useState<string[]>(t?.meta.cats ?? []);
  // 担当者（複数可）。新しいタスクは自分
  const [owners, setOwners] = useState<number[]>(t?.ownerIds ?? [p.data.myId]);
  // 割り当てる部署（Stock の部署。1 つ）
  // 新しいタスクの部署は、自分の所属する部署を入れておく（部署に入っていなければ部署なし）
  const myDept = p.data.members.find((m) => m.id === p.data.myId)?.deptId ?? null;
  const [dept, setDept] = useState<number | null>(t ? t.meta.dept ?? null : myDept);
  // 依頼者（誰からの依頼か）。新しいタスクは自分
  const [requester, setRequester] = useState<number | null>(t ? t.requesterId : p.data.myId);
  // 親タスク（1段まで）
  const [parent, setParent] = useState<number | undefined>(t ? t.meta.parent : p.defaultParent);
  const children = t ? p.data.tasks.filter((x) => x.meta.parent === t.id) : [];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // ノートの付け替えと、関連するメッセージ（どちらも、探して候補から選ぶ）
  const [pickedNote, setPickedNote] = useState<NoteHit | null>(null);
  // 選んであるものを変えるときだけ、探す欄を出す（ふだんは 1 行で済ませる）
  const [noteEdit, setNoteEdit] = useState(false);
  const [chatEdit, setChatEdit] = useState(false);
  const [parentEdit, setParentEdit] = useState(false);
  const [chat, setChat] = useState<{ group: number; msg?: number; text?: string } | null>(
    t?.meta.chat ? { group: t.meta.chat, msg: t.meta.chatMsg, text: t.meta.chatText } : null,
  );
  // 備考を、マークダウンの見た目で編集するか、文字のまま編集するか（選んだ側を次回も使う）
  const [md, setMd] = useState(() => localStorage.getItem(MD_KEY) === '1');
  const toggleMd = (on: boolean) => {
    setMd(on);
    localStorage.setItem(MD_KEY, on ? '1' : '0');
  };
  // 開いたときの内容。開いている間に一覧が取り込み直されても、これと比べて変えた項目だけを保存する
  const [openedAs] = useState(t ?? undefined);

  // ステータス・優先度・カテゴリは、選んでいるプロジェクトの一式から選ぶ
  const scheme = schemeOf(cfg, proj || null);
  const changeProject = (next: string) => {
    const s = schemeOf(cfg, next || null);
    setProj(next);
    // 移る先のプロジェクトに無い値は、近いものに置き換える・外す
    const closed = scheme.statuses.find((x) => x.id === status)?.closed ? 'close' : 'open';
    setStatus(resolveStatus(closed, status, s));
    if (!s.priorities.some((x) => x.id === prio)) setPrio('');
    setCats(cats.filter((c) => s.categories.some((x) => x.id === c)));
  };

  // 開いた時点で担当になっている人を先頭に並べる
  const initialOwners = t?.ownerIds ?? [p.data.myId];
  const memberList = [...p.data.members].sort(
    (a, b) => Number(initialOwners.includes(b.id)) - Number(initialOwners.includes(a.id)),
  );
  // 選んでいるプロジェクトで優先する部署が決めてあれば、その部署の人を部署ごとに先に出す
  const depts = schemeOf(cfg, proj || null).depts;
  const memberGroups = groupMembers(depts?.length ? p.data.members : memberList, p.data.departments, depts);

  const numOrUndef = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((v) => v !== x) : [...xs, x]);

  const save = async () => {
    if (!title.trim()) return setErr('件名を入れてください。');
    if (f.start && start && deadline && start > deadline) return setErr('開始日が期限日より後になっています。');
    // 親子は 1 段まで（一覧が古くて選べてしまった場合も、ここで止める）
    if (parent && children.length > 0) return setErr('子タスクを持つタスクは、ほかのタスクの子にできません（親子は 1 段まで）。');
    if (parent && tasksById.get(parent)?.meta.parent) return setErr('子タスクを親にすることはできません（親子は 1 段まで）。');
    const stockId = pickedNote?.id;
    setBusy(true);
    setErr('');
    // 使わない設定の項目は送らない（備考に残っている値を消さない）
    const meta = {
      ...(f.start ? { start: start || undefined } : {}),
      due: deadline && due ? due : undefined,
      ...(f.est ? { est: numOrUndef(est) } : {}),
      ...(f.prio ? { prio: prio || undefined } : {}),
      ...(f.cats ? { cats } : {}),
      // 部署を読めないときは送らない（備考に残っている値を消さない）
      ...(p.data.departments.length ? { dept: dept ?? undefined } : {}),
      // キーから自動で決まっているだけのときは、書き込まない（プロジェクトのキーを変えたら追従させる）
      ...(proj !== (t ? t.project ?? '' : '') || t?.meta.proj ? { proj: proj || undefined } : {}),
      chat: chat?.group, chatMsg: chat?.msg, chatText: chat?.text,
      // タスク化から作ったタスクの印は、同じグループに付いている間だけ残す
      chatNative: chat && t?.meta.chatNative && chat.group === t.meta.chat ? true : undefined, parent };
    try {
      if (t) {
        await p.actions.update(t.id, { title: title.trim(), note, status, deadline: deadline || null, ownerIds: owners, ...(requester != null ? { requesterId: requester } : {}), meta, ...(stockId ? { stockId } : {}) }, openedAs);
      } else {
        await p.actions.create({ title: title.trim(), note, status, deadline: deadline || null, ownerIds: owners, ...(requester != null ? { requesterId: requester } : {}), meta, stockId: stockId ?? null });
      }
      p.onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const chatUrl = chat ? `/teams/${p.teamDomain}/chat-groups/${chat.group}/chats` : null;
  // メッセージグループの一覧は、メッセージの欄に入ったときに 1 回だけ読む
  const [groups, setGroups] = useState<ChatGroupHit[]>([]);
  const loadGroups = () => { if (!groups.length) void p.actions.chatGroups().then(setGroups).catch(() => {}); };
  const memberName = (id: number) => p.data.members.find((m) => m.id === id)?.name ?? '';
  const parentTask = parent ? tasksById.get(parent) : undefined;
  // 親にできるのは、自分以外の、親を持たないタスク。子を持つタスクは子になれない（1段まで）
  const findParents = async (q: string) => {
    const words = q.toLowerCase().split(/[\s　]+/).filter(Boolean);
    return p.data.tasks
      .filter((x) => x.id !== t?.id && !x.meta.parent && words.every((w) => `${x.title} ${x.meta.src ?? ''} #${x.id}`.toLowerCase().includes(w)))
      .slice(0, 30);
  };
  const stockUrl = t?.stockId && t.groupId ? `/teams/${p.teamDomain}/dashboard/${t.groupId}/stocks/${t.stockId}/edit` : null;

  return (
    <Modal
      title={t ? `タスク ${t.meta.src ?? `#${t.id}`}` : 'タスクの追加'}
      onClose={p.onClose}
      footer={
        <>
          <button class="btn" onClick={p.onClose}>キャンセル</button>
          <button class="btn blue" disabled={busy} onClick={save}>{busy ? '保存中…' : t ? '保存' : '追加'}</button>
        </>
      }
    >
      {err && <div class="err" style={{ margin: '0 0 12px' }}>{err}</div>}
      <div class="form">
        {/* 1. 何のタスクか（件名と、もとになったノート・メッセージ）。Stock 標準のタスク画面と同じく、ノートを上に置く */}
        <label>件名</label>
        <input class="wide title" type="text" value={title} placeholder="何をするか" onInput={(e) => setTitle(e.currentTarget.value)} autofocus />

        <label>ノート</label>
        <div class="wide">
          {pickedNote ? (
            <div class="chosen">
              <span>→ {pickedNote.title}</span>
              <button type="button" class="btn link" onClick={() => setPickedNote(null)}>やめる</button>
            </div>
          ) : stockUrl ? (
            <div class="chosen">
              <a href={stockUrl} target="_blank" rel="noreferrer">{t!.stockTitle ?? 'ノートを開く'} ↗</a>
              {!noteEdit && <button type="button" class="btn link" onClick={() => setNoteEdit(true)}>変更</button>}
            </div>
          ) : null}
          {!pickedNote && (!stockUrl || noteEdit) && (
            <SearchPick<NoteHit>
              placeholder={stockUrl ? '別のノートに付け替えるときは、題名で探す' : 'ノートに付けるときは、題名で探す（付けなくても構いません）'}
              delay={500} min={2} search={(q) => p.actions.searchNotes(q)} onPick={(n) => { setPickedNote(n); setNoteEdit(false); }}
              row={(n) => <>{n.title} <span class="hint">{p.data.folders.find((x) => x.id === n.groupId)?.name ?? ''}　{n.updatedAt.slice(0, 10)}</span></>}
            />
          )}
          {pickedNote && (
            <div class="hint">保存するとこのノートに紐づきます（後から外すことはできません。別のノートへの付け替えはできます）。ノートのフォルダに居ない担当者・依頼者は外れます。</div>
          )}
        </div>

        {(chat || (!t?.stockId && !pickedNote)) && (
          <>
            <label>メッセージ</label>
            <div class="wide">
              {chat && (
                <div class="chosen">
                  <a href={chatUrl!} target="_blank" rel="noreferrer">{chat.msg && chat.text ? `「${chat.text}」` : chat.text || 'メッセージを開く'} ↗</a>
                  {!chatEdit && <button type="button" class="btn link" onClick={() => setChatEdit(true)}>変更</button>}
                  <button type="button" class="btn link" onClick={() => { setChat(null); setChatEdit(false); }}>外す</button>
                </div>
              )}
              {(!chat || chatEdit) && (
                <SearchPick<MessageHit | NamedGroup>
                  placeholder={chat ? '別のものにするときは、グループ名か、本文の言葉で探す' : 'ノートに付けないときは、メッセージグループの名前か、本文の言葉で探す'}
                  delay={800} min={2} onFocus={loadGroups}
                  instant={(q) => filterGroups(groups, q, p.data.members, p.data.myId)}
                  search={(q, page) => p.actions.searchMessages(q, page)} more="さらに前の 1 か月を探す"
                  onPick={(m) => {
                    setChatEdit(false);
                    if ('chatGroupId' in m) setChat({ group: m.chatGroupId, msg: m.id, text: m.text.replace(/\s+/g, ' ').slice(0, 40) });
                    else setChat({ group: m.id, text: m.name.slice(0, 40) });
                  }}
                  row={(m) => ('chatGroupId' in m ? (
                    <>
                      <span class="hint">{m.createdAt.slice(0, 10)}　{m.groupName}　{memberName(m.userId)}</span>
                      <br />{m.text.replace(/\s+/g, ' ').slice(0, 90)}
                    </>
                  ) : (
                    <><span class="tag" style={{ background: '#5d5a79' }}>グループ</span> {m.name} <span class="hint">（グループだけを結び付ける）</span></>
                  ))}
                />
              )}
            </div>
          </>
        )}

        {/* 2. だれが・どの状態で・いつまでに（いちばんよく変える所） */}
        <div class="sep" />
        <label>依頼者</label>
        <select value={requester != null ? String(requester) : ''} title="誰からの依頼か" onChange={(e) => e.currentTarget.value && setRequester(Number(e.currentTarget.value))}>
          {requester == null && <option value="">（依頼者なし）</option>}
          {requester != null && !p.data.members.some((m) => m.id === requester) && <option value={String(requester)}>（チームに居ない人）</option>}
          <MemberOptions groups={memberGroups} />
        </select>
        <label>担当者</label>
        <div class="owners">
          {owners.map((id) => (
            <span class="owner" key={id}>
              <Avatar m={p.data.members.find((m) => m.id === id)} />
              {memberName(id) || '（チームに居ない人）'}
              <button type="button" title="担当から外す" onClick={() => setOwners(owners.filter((x) => x !== id))}>×</button>
            </span>
          ))}
          <select value="" title="担当者を足す（複数可）" onChange={(e) => {
            const v = Number(e.currentTarget.value);
            e.currentTarget.value = '';
            if (v && !owners.includes(v)) setOwners([...owners, v]);
          }}>
            <option value="">{owners.length ? '＋ 担当者を足す' : '（担当者なし）＋ 足す'}</option>
            <MemberOptions groups={memberGroups.map((g) => ({ ...g, members: g.members.filter((m) => !owners.includes(m.id)) })).filter((g) => g.members.length)} />
          </select>
        </div>
        <label>状態</label>
        <select class={`short${p.data.departments.length ? '' : ' wide'}`} value={status} onChange={(e) => setStatus(e.currentTarget.value)}>
          {scheme.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {p.data.departments.length > 0 && (
          <>
            <label>部署</label>
            <select class="short" value={dept != null ? String(dept) : ''} title="部署に割り当てると、その部署の人の「自分」の絞り込みにも出ます" onChange={(e) => setDept(e.currentTarget.value ? Number(e.currentTarget.value) : null)}>
              <option value="">（部署なし）</option>
              {dept != null && !p.data.departments.some((d) => d.id === dept) && <option value={String(dept)}>（無くなった部署）</option>}
              {p.data.departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
            </select>
          </>
        )}

        {f.start ? (
          <>
            <label>開始日</label>
            <input class="date" type="date" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
          </>
        ) : null}
        <label>期限日</label>
        <div class={`duebox${f.start ? '' : ' wide'}`}>
          <select value={dueChoice} onChange={(e) => pickDue(e.currentTarget.value)} title="はっきり決まっていない期限は、「今週中」「今月中」のように入れられます">
            <option value="d">日付を指定</option>
            {DUE_CHOICES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            {dueChoice === 'keep' && <option value="keep">{dueLabel(deadline, due as DuePrecision, new Date())}</option>}
          </select>
          <input
            class="date" type="date"
            value={deadline}
            onInput={(e) => {
              // 日付をじかに選んだら、その日が期限
              setDeadline(e.currentTarget.value);
              setDue('');
            }}
          />
        </div>

        {/* 3. 分け方と、かかる時間 */}
        <div class="sep" />
        {cfg.projects.length > 0 && (
          <>
            <label>プロジェクト</label>
            <select class={f.prio ? '' : 'wide'} value={proj} onChange={(e) => changeProject(e.currentTarget.value)}>
              <option value="">（なし）</option>
              {cfg.projects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </>
        )}
        {f.prio ? (
          <>
            <label>優先度</label>
            <select class={cfg.projects.length > 0 ? 'short' : 'short wide'} value={prio} onChange={(e) => setPrio(e.currentTarget.value)}>
              <option value="">（なし）</option>
              {scheme.priorities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </>
        ) : null}

        {f.cats && scheme.categories.length > 0 && (
          <>
            <label>カテゴリ</label>
            <div class="wide checks">
              {scheme.categories.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={cats.includes(c.id)} onChange={() => setCats(toggle(cats, c.id))} /> {c.name}
                </label>
              ))}
            </div>
          </>
        )}

        {f.est && (
          <>
            <label>工数</label>
            <div class="wide hours">
              <label>予定 <input type="number" min="0" step="0.25" value={est} onInput={(e) => setEst(e.currentTarget.value)} /> h</label>
            </div>
          </>
        )}

        {/* 4. くわしい内容 */}
        <div class="sep" />
        <label>
          備考
          <div class="tabs mini">
            <button type="button" class={md ? '' : 'on'} onClick={() => toggleMd(false)} title="書いた文字のまま編集する">テキスト</button>
            <button type="button" class={md ? 'on' : ''} onClick={() => toggleMd(true)} title="見出し・箇条書き・表などの見た目のまま編集する">マークダウン</button>
          </div>
        </label>
        {md ? (
          <MarkdownEditor value={note} onChange={setNote} />
        ) : (
          <textarea class="wide" value={note} placeholder="Markdown で書けます（# 見出し、- 箇条書き、- [ ] チェック、**太字**、[文字](URL)）" onInput={(e) => setNote(e.currentTarget.value)} />
        )}

        {/* 5. 親子（1 段まで: 子タスクは、さらに子を持てない。子を持つタスクは、ほかのタスクの子になれない） */}
        <div class="sep" />
        {children.length === 0 && (
          <>
            <label>親タスク</label>
            <div class="wide">
              {parent && (
                <div class="chosen">
                  <a href="#" onClick={(e) => { e.preventDefault(); p.onOpen?.(parent); }}>{parentTask ? parentTask.title : `#${parent}（一覧に無いタスク。完了済みかもしれません）`}</a>
                  {!parentEdit && <button type="button" class="btn link" onClick={() => setParentEdit(true)}>変更</button>}
                  <button type="button" class="btn link" onClick={() => { setParent(undefined); setParentEdit(false); }}>外す</button>
                </div>
              )}
              {(!parent || parentEdit) && (
                <SearchPick<Task>
                  placeholder={parent ? '別の親タスクにするときは、件名で探す' : 'ほかのタスクの子にするときは、親にするタスクを件名で探す'}
                  search={findParents} onPick={(x) => { setParent(x.id); setParentEdit(false); }}
                  row={(x) => <><b>{x.meta.src ?? `#${x.id}`}</b> {x.title}</>}
                />
              )}
              {parent && <div class="hint">子タスクは、さらに子タスクを持てません（親子は 1 段まで）。</div>}
            </div>
          </>
        )}
        {t && !parent && !t.meta.parent && (
          <>
            <label>子タスク</label>
            <div class="wide">
              {children.map((c) => {
                const st = schemeOf(cfg, c.project).statuses.find((s) => s.id === c.status);
                return (
                  <div class="child" key={c.id}>
                    <span class="tag" style={{ background: st?.color ?? '#999' }}>{st?.name ?? c.status}</span>
                    <a href="#" onClick={(e) => { e.preventDefault(); p.onOpen?.(c.id); }}>{c.title}</a>
                    <span class="hint">{c.ownerIds.map(memberName).filter(Boolean).join('・')}{c.deadline ? `　期限 ${c.deadline.slice(5).replace('-', '/')}` : ''}</span>
                  </div>
                );
              })}
              {children.length > 0 && <div class="hint">完了 {children.filter((c) => c.stockStatus === 'close').length} / {children.length} 件（完了済みは「完了を含める」にすると出ます）。子タスクがあるので、このタスクはほかのタスクの子にできません（親子は 1 段まで）。</div>}
              {p.onAddChild && <button type="button" class="btn" style={{ marginTop: children.length ? '4px' : 0 }} onClick={() => p.onAddChild!(t.id)}>＋ 子タスクを追加</button>}
            </div>
          </>
        )}

        {t && (t.repeating || t.closedAt) && (
          <div class="wide hint" style={{ gridColumn: '1 / 5' }}>
            {t.repeating && '↻ 繰り返しタスク（完了・再開は Stock の画面で）　'}
            {t.closedAt && `完了: ${t.closedAt.slice(0, 10)}`}
          </div>
        )}
      </div>
    </Modal>
  );
}
