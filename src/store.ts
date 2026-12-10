import { Announcer, type Seen } from './announce';
import { isWeekLayout } from './model/dates';
import { joinComment, resolveProject, splitComment, toTask } from './model/meta';
import { changedOnly, mergeConfig, overwritten } from './model/merge';
import { chatMode, noteMode, schemeOf, validScheme } from './model/scheme';
import { ALL_FIELDS, DEFAULT_CONFIG, isNotifyMode, type Config, type Department, type Folder, type Member, type Scheme, type StockTask, type Task } from './model/types';
import * as api from './stock/api';
import type { Actions, Data, NewTask, TaskPatch } from './ui/common';

/**
 * チーム共有の設定も Stock の中に置く。ノートに付かない完了済みタスクの備考に JSON で持つ
 * （備考の更新は通知も未読も出さない）。
 * - 全体用の1件（CONFIG_TITLE）: プロジェクトの一覧、拡張項目を使うかどうか、プロジェクトなしのタスク用の一式
 * - プロジェクトごとに1件（projectTitle）: そのプロジェクトのステータス・優先度・カテゴリ
 */
export const CONFIG_PREFIX = '【Stock Tasks 設定】';
export const CONFIG_TITLE = `${CONFIG_PREFIX}消さないでください`;
export const projectTitle = (name: string) => `${CONFIG_PREFIX}プロジェクト「${name}」消さないでください`;
const MAX_OPEN = 3000;
const MAX_CLOSED = 500;

type Global = Omit<Config, 'schemes'>;
const pick = (c: Scheme): Scheme => ({
  statuses: c.statuses, priorities: c.priorities ?? [], categories: c.categories ?? [],
  ...(Array.isArray(c.depts) && c.depts.length ? { depts: c.depts.filter((x) => typeof x === 'number') } : {}),
  ...(isWeekLayout(c.cal) ? { cal: c.cal } : {}),
  ...(c.post === false ? { post: false } : {}),
  ...(isNotifyMode(c.notifyNote) ? { notifyNote: c.notifyNote } : {}),
  ...(isNotifyMode(c.notifyChat) ? { notifyChat: c.notifyChat } : {}),
});

/** ノートのメッセージに知らせるときに比べる所（状態の名前・完了かどうか・開始日） */
const seen = (t: Task, config: Config): Seen => ({
  status: schemeOf(config, t.project).statuses.find((s) => s.id === t.status)?.name ?? t.status,
  closed: t.stockStatus === 'close',
  start: t.meta.start ?? '',
});

export function parseGlobal(comment: string | null): Global | null {
  try {
    const c = JSON.parse(comment ?? '');
    if (c?.version === 2) {
      if (!validScheme(c.base)) return null;
      return { version: 2, projects: c.projects ?? [], fields: { ...ALL_FIELDS, ...c.fields }, base: pick(c.base) };
    }
    // 旧形式（1件に全部入っていた）。その一式を共通の一式として引き継ぐ
    if (!validScheme(c)) return null;
    return { version: 2, projects: c.projects ?? [], fields: ALL_FIELDS, base: pick(c) };
  } catch {
    return null;
  }
}

export function parseProject(comment: string | null): { project: string; scheme: Scheme } | null {
  try {
    const c = JSON.parse(comment ?? '');
    if (typeof c?.project !== 'string' || !validScheme(c)) return null;
    return { project: c.project, scheme: pick(c) };
  } catch {
    return null;
  }
}

export const globalJson = (c: Config) => JSON.stringify({ version: 2, projects: c.projects, fields: c.fields, base: c.base });
export const projectJson = (c: Config, id: string) => JSON.stringify({ version: 1, project: id, ...pick(schemeOf(c, id)) });

export interface Snapshot extends Data {
  loading: boolean;
  error: string | null;
  /** 件数の上限で読み切れなかった */
  truncated: boolean;
  closedLoaded: boolean;
  /** 拡張が更新され、このページのスクリプトが古い版になった（定期読み込みは止めてある） */
  stale: boolean;
}

export class Store implements Actions {
  private raw = new Map<number, StockTask>();
  private configTask: StockTask | null = null;
  private projectTasks = new Map<string, StockTask>();
  private companyId = 0;
  private listeners = new Set<() => void>();
  /** タスクごとの書き込みの列。同じタスクへの書き込みは順に行う（読み直し→書き込みが重なると片方が消える） */
  private queue = new Map<number, Promise<void>>();
  /** 進行中の書き込みの数と、読み込みの世代。書き込み中に始まった・終わった読み込みの結果は捨てる */
  private writing = 0;
  private gen = 0;
  snap: Snapshot = {
    myId: 0, members: [], departments: [], folders: [], config: DEFAULT_CONFIG, tasks: [],
    loading: true, error: null, truncated: false, closedLoaded: false, stale: false,
  };

  /** タスクの変更を、ノートやメッセージに少し待ってからまとめて知らせる */
  private announcer = new Announcer(async (dest, message, mentionIds) => {
    try {
      const names = new Map(this.snap.members.map((m) => [m.id, m.name] as const));
      const head = mentionIds.map((id) => `@${names.get(id) ?? '（不明な人）'}さん:`).join(' ');
      const text = `${head}\n${message}`;
      if (dest.kind === 'note') await api.postToNote(dest.id, text, mentionIds);
      else await api.postToChat(dest.id, text, mentionIds, dest.reply);
    } catch (e) {
      const where = dest.kind === 'note' ? 'ノート' : 'メッセージ';
      this.set({ error: `${where}への投稿に失敗しました（タスクの変更は保存されています）。${e instanceof Error ? e.message : String(e)}` });
    }
  });

  constructor(private domain: string) {
    // 画面を離れるときは、待っている分をすぐに投稿する
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void this.announcer.flushAll();
      });
    }
  }

  /**
   * 変える前と後を比べて、知らせる分を覚える（was が null なら作ったとき）。
   * - ノート: 「状態の変更すべて」のときだけ、状態・開始日の変更を依頼者に（完了・再開は Stock が知らせる）
   * - メッセージ: 作成・完了・再開（「作成・状態の変更すべて」なら状態・開始日の変更も）を、依頼者と担当者に。
   *   「タスク化」から作ったタスクの作成・完了・再開は、Stock がそのメッセージに知らせるので送らない
   */
  private announce(was: Task | null, now: Task, config: Config) {
    const scheme = schemeOf(config, now.project);
    const me = this.snap.myId;
    const after = seen(now, config);
    const before = was ? seen(was, config) : null;
    if (before && before.status === after.status && before.start === after.start && before.closed === after.closed) return;
    const base = { taskId: now.id, title: now.title, before, after };
    if (before && now.stockId && noteMode(scheme) === 'all') {
      const to = now.requesterId && now.requesterId !== me ? [now.requesterId] : [];
      this.announcer.record({ ...base, dest: { kind: 'note', id: now.stockId }, to, withChanges: true, withClose: false });
    }
    const mode = chatMode(scheme);
    if (now.meta.chat && mode !== 'off') {
      const to = [...new Set([now.requesterId, ...now.ownerIds])].filter((id): id is number => !!id && id !== me);
      const withClose = !now.meta.chatNative;
      const withChanges = mode === 'all';
      if (withClose || withChanges) {
        this.announcer.record({ ...base, dest: { kind: 'chat', id: now.meta.chat, reply: now.meta.chatMsg }, to, withChanges, withClose });
      }
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(p: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((f) => f());
  }

  private rebuild(p: Partial<Snapshot> = {}) {
    const config = p.config ?? this.snap.config;
    const tasks = [...this.raw.values()].map((t) => toTask(t, config));
    this.set({ ...p, tasks });
  }

  private fail(e: unknown) {
    this.set({ loading: false, error: e instanceof Error ? e.message : String(e) });
  }

  setError(error: string | null) {
    this.set({ error });
  }

  markStale() {
    if (!this.snap.stale) this.set({ stale: true });
  }

  async init(withClosed: boolean): Promise<void> {
    try {
      if (!this.companyId) this.companyId = await api.findCompanyId(this.domain);
      const [{ members, myId }, folders, departments] = await Promise.all([
        api.fetchMembers(this.companyId),
        api.fetchFolders(this.companyId).catch((): Folder[] => []),
        // 部署を使っていないチーム・読めないときは、部署なしで動かす
        api.fetchDepartments(this.companyId).catch((): Department[] => []),
      ]);
      this.set({ members, myId, folders, departments });
      await this.reload(withClosed);
    } catch (e) {
      this.fail(e);
    }
  }

  private async loadConfig(): Promise<Config> {
    const found: StockTask[] = [];
    for (const st of ['close', 'open'] as const) {
      const r = await api.fetchTasks(this.companyId, st, 100, { q: CONFIG_PREFIX });
      found.push(...r.tasks.filter((t) => t.title.startsWith(CONFIG_PREFIX) && !t.stock_id));
    }
    // 同時に作られて複数あるときは、いちばん古いものを全員が使う
    found.sort((a, b) => a.id - b.id);
    let global: Global | null = null;
    this.configTask = null;
    this.projectTasks.clear();
    const schemes: Record<string, Scheme> = {};
    for (const t of found) {
      if (t.title === CONFIG_TITLE) {
        const g: Global | null = global ? null : parseGlobal(t.comment);
        if (g) {
          global = g;
          this.configTask = t;
        }
        continue;
      }
      const p = parseProject(t.comment);
      if (p && !this.projectTasks.has(p.project)) {
        this.projectTasks.set(p.project, t);
        schemes[p.project] = p.scheme;
      }
    }
    if (!global) return DEFAULT_CONFIG;
    // 一覧から消されたプロジェクトの一式は使わない
    const live = Object.fromEntries(global.projects.filter((p) => schemes[p.id]).map((p) => [p.id, schemes[p.id]]));
    return { ...global, schemes: live };
  }

  /** silent は、裏での定期的な取り込み。読み込み中の表示を出さず、失敗しても黙って次を待つ */
  /** 前回読んだ件数。次の読み込みを 1 回で取り切るのに使う */
  private counts: { open?: number; close?: number } = {};
  /** 最後にタスクの一覧を読み終えた時刻（定期読み込みの間隔を決めるのに使う） */
  loadedAt = 0;

  /**
   * タスクの一覧を読み直す。
   * - silent: 定期読み込み用。書き込み中・読み込み中は飛ばし、失敗しても画面に出さない
   * - withConfig: 設定（チーム共有）も読み直すか。定期読み込みでは読まない
   */
  async reload(withClosed = this.snap.closedLoaded, silent = false, withConfig = !silent): Promise<void> {
    if (silent && (this.writing > 0 || this.snap.loading)) return;
    const gen = ++this.gen;
    if (!silent) this.set({ loading: true, error: null });
    try {
      const [config, open, closed] = await Promise.all([
        withConfig ? this.loadConfig() : Promise.resolve(this.snap.config),
        api.fetchTasks(this.companyId, 'open', MAX_OPEN, {}, this.counts.open),
        withClosed ? api.fetchTasks(this.companyId, 'close', MAX_CLOSED, {}, this.counts.close) : Promise.resolve(null),
      ]);
      // 読んでいる間に書き込みや別の読み込みが始まっていたら、古い内容で上書きしない
      if (silent && (gen !== this.gen || this.writing > 0)) return;
      this.counts.open = open.tasks.length;
      if (closed) this.counts.close = closed.tasks.length;
      this.loadedAt = Date.now();
      this.raw.clear();
      for (const t of [...open.tasks, ...(closed?.tasks ?? [])]) {
        if (!(t.title.startsWith(CONFIG_PREFIX) && !t.stock_id)) this.raw.set(t.id, t);
      }
      this.rebuild({ config, loading: false, truncated: open.truncated, closedLoaded: withClosed });
    } catch (e) {
      if (!silent) this.fail(e);
    }
  }

  /** 標準のタスク画面に欄を出すとき用。タスク一覧は読まず、設定だけ読む。 */
  async configOnly(): Promise<Config> {
    if (!this.companyId) this.companyId = await api.findCompanyId(this.domain);
    const config = await this.loadConfig();
    this.set({ config });
    return config;
  }

  /** 設定画面を開く前に、他の人が変えた設定を取り込む（タスクの一覧は読み直さない） */
  async refreshConfig(): Promise<void> {
    if (!this.companyId) return;
    const config = await this.loadConfig();
    this.rebuild({ config });
  }

  searchNotes(q: string): Promise<api.NoteHit[]> {
    return api.searchNotes(this.companyId, q.trim().split(/[\s　]+/).filter(Boolean));
  }

  private groups: Promise<api.ChatGroupHit[]> | null = null;
  /** メッセージグループの一覧。画面を開いている間に 1 回だけ読む（失敗したら、次に頼まれたときに読み直す） */
  chatGroups(): Promise<api.ChatGroupHit[]> {
    this.groups ??= api.fetchChatGroups(this.companyId).catch((e) => {
      this.groups = null;
      throw e;
    });
    return this.groups;
  }

  private peoplePromise: Promise<{ members: Member[]; myId: number }> | null = null;
  /** メンバーと自分の id。ボードを開いていれば、読み込み済みのものを使う（Stock 標準の画面の欄から使う） */
  people(): Promise<{ members: Member[]; myId: number }> {
    if (this.snap.members.length) return Promise.resolve({ members: this.snap.members, myId: this.snap.myId });
    this.peoplePromise ??= (async () => {
      if (!this.companyId) this.companyId = await api.findCompanyId(this.domain);
      return api.fetchMembers(this.companyId);
    })().catch((e) => {
      this.peoplePromise = null;
      throw e;
    });
    return this.peoplePromise;
  }

  searchMessages(q: string, page: number): Promise<api.MessageHit[]> {
    return api.searchMessages(this.companyId, q.trim(), page);
  }

  async ensureClosed(): Promise<void> {
    if (!this.snap.closedLoaded && !this.snap.loading) await this.reload(true);
  }

  update(id: number, patch: TaskPatch, base?: Task): Promise<void> {
    const run = (this.queue.get(id) ?? Promise.resolve()).catch(() => {}).then(() => this.updateNow(id, patch, base));
    const tail = run.catch(() => {}).then(() => {
      if (this.queue.get(id) === tail) this.queue.delete(id);
    });
    this.queue.set(id, tail);
    return run;
  }

  private async updateNow(id: number, given: TaskPatch, base?: Task): Promise<void> {
    const before = this.raw.get(id);
    if (!before) return;
    this.writing++;
    this.gen++;
    try {
      const config = this.snap.config;
      // 他の人が書き換えているかもしれないので、書く直前に読み直す
      const cur = await api.fetchTask(id);
      const { note, meta } = splitComment(cur.comment);
      // 編集画面を開いたときから変えた項目だけを書く。開いている間に他の人が変えた別の項目は、そのまま残る
      const patch = base ? changedOnly(given, base) : given;
      const clash = base ? overwritten(patch, base, toTask(cur, config)) : [];
      const w: api.TaskWrite = {};
      const nextMeta = { ...meta, ...patch.meta };

      if (patch.status !== undefined) {
        // ステータスは、タスクのプロジェクトの一式から探す
        const def = schemeOf(config, resolveProject(nextMeta, config)).statuses.find((s) => s.id === patch.status);
        if (!def) throw new Error('このタスクのプロジェクトには無いステータスです。プロジェクトで絞り込むか、設定でステータスを足してください。');
        const want = def.closed ? 'close' : 'open';
        if (want !== cur.status) {
          if (cur.task_repeat_group_id) {
            throw new Error('繰り返しタスクの完了・再開は、Stock のタスク画面で行ってください（どの回まで変えるかを選ぶ必要があるため）。');
          }
          w.status = want;
        }
        nextMeta.status = def.id;
      }
      if (patch.title !== undefined && patch.title !== cur.title) w.title = patch.title;
      if (patch.deadline !== undefined && (patch.deadline || null) !== (cur.deadline || null)) w.deadline = patch.deadline;
      if (patch.ownerIds !== undefined) {
        const a = [...patch.ownerIds].sort().join(',');
        const b = (cur.owners ?? []).map((o) => o.id).sort().join(',');
        if (a !== b) w.owners = patch.ownerIds.map((x) => ({ id: x }));
      }
      if (patch.requesterId !== undefined && patch.requesterId !== cur.requester_id) w.requester_id = patch.requesterId;
      if (patch.stockId !== undefined && patch.stockId !== cur.stock_id) w.to_stock_id = patch.stockId;
      const comment = joinComment(patch.note ?? note, nextMeta);
      if (comment !== (cur.comment ?? '')) w.comment = comment;

      if (Object.keys(w).length === 0) {
        this.raw.set(id, { ...cur, stock: cur.stock ?? before.stock });
        this.rebuild();
        return;
      }
      // 先に画面へ反映する
      this.raw.set(id, {
        ...cur, ...w, comment: w.comment ?? cur.comment, deadline: w.deadline === undefined ? cur.deadline : w.deadline,
        owners: w.owners ?? cur.owners, stock: cur.stock ?? before.stock,
      } as StockTask);
      this.rebuild({ error: null });
      let saved = await api.updateTask(cur, w);
      // ノートを付け替えたときは、ノートの題名・フォルダと、Stock 側で外れた担当者を読み直す
      if (w.to_stock_id) saved = await api.fetchTask(id);
      const kept = { ...saved, stock: saved.stock ?? (w.to_stock_id ? null : before.stock) };
      this.raw.set(id, kept);
      this.announce(toTask(cur, config), toTask(kept, config), config);
      this.rebuild(clash.length ? { error: `「${saved.title}」の${clash.join('・')}は、編集中に他の人も変えていました。あなたの内容で保存しています。` } : {});
    } catch (e) {
      this.raw.set(id, before);
      this.rebuild();
      this.fail(e);
      throw e;
    } finally {
      this.writing--;
    }
  }

  async create(t: NewTask): Promise<void> {
    const [made] = await this.createMany([t]);
    // メッセージに付けて作ったときは、作成を知らせる（取り込みでは知らせない）
    if (made) this.announce(null, toTask(made, this.snap.config), this.snap.config);
    await this.reload();
  }

  /** 取り込み用。1件ずつ順に作る（Stock 側に一括作成の API は無い）。 */
  async createMany(list: NewTask[], onProgress?: (done: number) => void): Promise<(StockTask | null)[]> {
    const config = this.snap.config;
    let done = 0;
    const made: (StockTask | null)[] = [];
    for (const t of list) {
      const statuses = schemeOf(config, resolveProject(t.meta, config)).statuses;
      const def = statuses.find((s) => s.id === t.status) ?? statuses[0];
      const r = await api.createTask(this.companyId, {
        title: t.title,
        comment: joinComment(t.note, { ...t.meta, status: def.id }),
        status: def.closed ? 'close' : 'open',
        deadline: t.deadline,
        owners: t.ownerIds.map((id) => ({ id })),
        requester_id: t.requesterId ?? this.snap.myId,
        ...(t.stockId ? { stock_id: t.stockId } : {}),
      });
      made.push(r);
      onProgress?.(++done);
    }
    return made;
  }

  async saveConfig(mine: Config, base?: Config): Promise<void> {
    this.writing++;
    this.gen++;
    try {
      // 直前に読み直し、他の人が先に作っていればそれを更新する。
      // 設定画面を開いた後に他の人が変えた所は、自分が変えていなければ残す
      const theirs = await this.loadConfig();
      const c = base && this.configTask ? mergeConfig(base, mine, theirs) : mine;
      const make = (title: string, comment: string) =>
        api.createTask(this.companyId, { title, comment, status: 'close', deadline: null, owners: [], requester_id: this.snap.myId });
      // プロジェクトごとの設定（1プロジェクト1タスク）
      for (const p of c.projects) {
        const title = projectTitle(p.name);
        const comment = projectJson(c, p.id);
        const cur = this.projectTasks.get(p.id);
        if (!cur) await make(title, comment);
        else if (cur.comment !== comment || cur.title !== title) await api.updateTask(cur, { comment, title });
      }
      // 全体の設定
      const comment = globalJson(c);
      if (!this.configTask) await make(CONFIG_TITLE, comment);
      else if (this.configTask.comment !== comment) await api.updateTask(this.configTask, { comment });
      await this.reload();
    } catch (e) {
      this.fail(e);
      throw e;
    } finally {
      this.writing--;
    }
  }

  memberMap(): Map<number, Member> {
    return new Map(this.snap.members.map((m) => [m.id, m]));
  }

  visibleTasks(): Task[] {
    return this.snap.tasks;
  }
}
