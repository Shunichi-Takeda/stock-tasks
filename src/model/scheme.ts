import type { Config, NotifyMode, OptionDef, Scheme, StatusDef } from './types';

export const NO_PROJECT = '-';

/** プロジェクトの一式。プロジェクトなし（null）と、一式をまだ持たないプロジェクトは共通の一式。 */
export function schemeOf(config: Config, project: string | null | undefined): Scheme {
  return (project && config.schemes[project]) || config.base;
}

export const cloneScheme = (s: Scheme): Scheme => ({
  statuses: s.statuses.map((x) => ({ ...x })),
  priorities: s.priorities.map((x) => ({ ...x })),
  categories: s.categories.map((x) => ({ ...x })),
  ...(s.depts?.length ? { depts: [...s.depts] } : {}),
  ...(s.cal ? { cal: s.cal } : {}),
  ...(s.post === false ? { post: false } : {}),
  ...(s.notifyNote ? { notifyNote: s.notifyNote } : {}),
  ...(s.notifyChat ? { notifyChat: s.notifyChat } : {}),
});

/** 新しいタスクの優先度の初期値。「中」という名前の優先度があればそれ、無ければ指定なし */
export const defaultPrio = (s: Scheme): string => s.priorities.find((x) => x.name === '中')?.id ?? '';

/** ノートへの知らせの範囲（旧設定の post: false は off） */
export const noteMode = (s: Scheme): NotifyMode => s.notifyNote ?? (s.post === false ? 'off' : 'all');
/** メッセージへの知らせの範囲（初期値は作成・完了時のみ） */
export const chatMode = (s: Scheme): NotifyMode => s.notifyChat ?? 'close';

const union = <T extends OptionDef>(lists: T[][]): T[] => {
  const seen = new Map<string, T>();
  for (const l of lists) for (const x of l) if (!seen.has(x.id)) seen.set(x.id, x);
  return [...seen.values()];
};

/**
 * 複数のプロジェクトをまとめて見るときの一式。id が同じものは1つにまとめる
 * （新しいプロジェクトは共通の一式を写して作るので、手を加えていなければ id は同じ）。
 * projects が空なら、共通と全プロジェクト。NO_PROJECT は共通の一式を指す。
 */
export function mergedScheme(config: Config, projects: string[]): Scheme {
  const ids = projects.length ? projects : [NO_PROJECT, ...config.projects.map((p) => p.id)];
  const list = ids.map((id) => schemeOf(config, id === NO_PROJECT ? null : id));
  // 1つのプロジェクトだけを見ているときは、設定した並びのまま出す
  if (list.length === 1) return list[0];
  const statuses = union<StatusDef>(list.map((s) => s.statuses));
  return {
    // 完了扱いの列は右に寄せる
    statuses: [...statuses.filter((s) => !s.closed), ...statuses.filter((s) => s.closed)],
    priorities: union(list.map((s) => s.priorities)),
    categories: union(list.map((s) => s.categories)),
    // 優先する部署は、プロジェクトの順に足し合わせる
    depts: [...new Set(list.flatMap((s) => s.depts ?? []))],
    // カレンダーの週の並びは、決めてあるプロジェクトのうち最初のもの
    cal: list.find((s) => s.cal)?.cal,
  };
}

export function validScheme(s: Scheme | null | undefined): boolean {
  return !!s && Array.isArray(s.statuses) && s.statuses.some((x) => x.closed) && s.statuses.some((x) => !x.closed);
}
