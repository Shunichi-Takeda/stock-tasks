import { cloneScheme, schemeOf } from '../model/scheme';
import type { Config, Member, OptionDef, ProjectDef, Scheme, StatusDef } from '../model/types';
import type { NewTask } from '../ui/common';
import type { Row } from './exchange';

const CLOSED_NAMES = /^(完了|クローズ|終了|done|closed?|resolved?|解決済み?)$/i;
const PALETTE = ['#886aea', '#f28b3c', '#11c1f3', '#ffc900', '#5eb5a6', '#888888', '#4488c5', '#ed8077'];
const norm = (s: string) => s.replace(/[\s　]/g, '').toLowerCase();

const BACKLOG_DEFAULT: Record<string, string> = { 未対応: 'open', 処理中: 'doing', 処理済み: 'resolved', 完了: 'closed' };

type Kind = 'statuses' | 'priorities' | 'categories';

export interface ImportPlan {
  config: Config;
  configChanged: boolean;
  tasks: NewTask[];
  /** メンバーに見つからなかった担当者名 → 件数 */
  unmatched: Map<string, number>;
  added: { statuses: string[]; priorities: string[]; categories: string[]; projects: string[] };
}

/**
 * CSV の行を、作成するタスクと設定の追加分に直す。
 * プロジェクトは、キー（課題キーの頭）→ 名前の順で突き合わせ、無ければ addMissing のとき作る。
 * 状態・優先度・カテゴリは、その行のプロジェクトの一式の中で名前を突き合わせ、無いものは addMissing のときその一式に足す。
 * 担当者は表示名で突き合わせ、見つからなければ担当者なしで作る。
 */
export function planImport(rows: Row[], config: Config, members: Member[], addMissing: boolean, makeId: () => string): ImportPlan {
  const cfg: Config = {
    ...config,
    projects: [...config.projects],
    base: cloneScheme(config.base),
    schemes: Object.fromEntries(Object.entries(config.schemes).map(([k, v]) => [k, cloneScheme(v)])),
  };
  const added = { statuses: [] as string[], priorities: [] as string[], categories: [] as string[], projects: [] as string[] };
  const unmatched = new Map<string, number>();
  const memberBy = new Map(members.map((m) => [norm(m.name), m.id]));
  const note = (kind: keyof typeof added, name: string) => !added[kind].includes(name) && added[kind].push(name);

  const project = (r: Row): string | undefined => {
    const key = r.projectKey.trim();
    const name = r.project.trim() || key;
    if (!name) return undefined;
    const hit =
      (key && cfg.projects.find((p) => p.key && norm(p.key) === norm(key))) ||
      cfg.projects.find((p) => norm(p.name) === norm(name));
    if (hit) return hit.id;
    if (!addMissing) return undefined;
    const item: ProjectDef = { id: makeId(), name, color: PALETTE[cfg.projects.length % PALETTE.length], ...(key ? { key } : {}) };
    cfg.projects.push(item);
    // 新しいプロジェクトは、共通の一式を写して始める
    cfg.schemes[item.id] = cloneScheme(cfg.base);
    note('projects', name);
    return item.id;
  };

  /** そのプロジェクトの一式（足せるよう、まだ持っていなければ共通を写して持たせる）。 */
  const own = (proj: string | undefined): Scheme => {
    if (!proj) return cfg.base;
    if (!cfg.schemes[proj] && addMissing) cfg.schemes[proj] = cloneScheme(cfg.base);
    return schemeOf(cfg, proj);
  };

  const resolve = <T extends OptionDef>(list: T[], name: string, kind: Kind, make: (id: string, color: string) => T): string | undefined => {
    if (!name) return undefined;
    // 「処理済み（本番デプロイ待ち）」のように補足を付けた名前は、括弧の前でも突き合わせる
    const hit = list.find((x) => norm(x.name) === norm(name) || norm(x.name.split(/[（(]/)[0]) === norm(name));
    if (hit) return hit.id;
    // 名前を変えてあっても、Backlog の初期ステータスは初期の id（open / doing / resolved / closed）に入れる
    const std = kind === 'statuses' ? BACKLOG_DEFAULT[norm(name)] : undefined;
    if (std && list.some((x) => x.id === std)) return std;
    if (!addMissing) return undefined;
    const item = make(makeId(), PALETTE[list.length % PALETTE.length]);
    list.push(item);
    note(kind, name);
    return item.id;
  };

  const tasks = rows.map((r): NewTask => {
    const proj = project(r);
    const s = own(proj);
    const closed = CLOSED_NAMES.test(r.status.trim());
    const status =
      resolve<StatusDef>(s.statuses, r.status, 'statuses', (id, color) => ({ id, name: r.status, color, closed })) ??
      // 足さない場合は、名前から完了かどうかだけ引き継ぐ
      s.statuses.find((x) => x.closed === closed)!.id;
    const prio = resolve(s.priorities, r.priority, 'priorities', (id, color) => ({ id, name: r.priority, color }));
    const cats = r.categories
      .map((c) => resolve(s.categories, c, 'categories', (id, color) => ({ id, name: c, color })))
      .filter((x): x is string => !!x);
    // 担当者は複数可（「、」「,」区切り）。見つからない名前は数えて知らせる
    const ownerIds: number[] = [];
    for (const name of r.assignee.split(/[、,，]/).map((x) => x.trim()).filter(Boolean)) {
      const id = memberBy.get(norm(name));
      if (id == null) unmatched.set(name, (unmatched.get(name) ?? 0) + 1);
      else if (!ownerIds.includes(id)) ownerIds.push(id);
    }
    return {
      title: r.title,
      note: r.description,
      deadline: r.due || null,
      ownerIds,
      status,
      stockId: null,
      meta: {
        start: r.start || undefined,
        est: r.est ?? undefined,
        act: r.act ?? undefined,
        prio,
        cats: cats.length ? cats : undefined,
        src: r.key || undefined,
        proj,
      },
    };
  });

  const configChanged = added.statuses.length + added.priorities.length + added.categories.length + added.projects.length > 0;
  return { config: cfg, configChanged, tasks, unmatched, added };
}
