import { alive } from './alive';

/**
 * 拡張を動かすチーム（URL の /teams/<ここ>/）。拡張のオプション画面（public/options.html）で変える。
 * 何も保存していなければ linklive だけ。
 */
export const TEAMS_KEY = 'teams';
export const DEFAULT_TEAMS = ['linklive'];

let teams: string[] | null = null;
const listeners = new Set<() => void>();

export function loadTeams(onChange: () => void): void {
  listeners.add(onChange);
  if (!alive()) return;
  void chrome.storage.sync.get(TEAMS_KEY).then((r) => {
    teams = Array.isArray(r[TEAMS_KEY]) ? (r[TEAMS_KEY] as string[]) : DEFAULT_TEAMS;
    listeners.forEach((f) => f());
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes[TEAMS_KEY]) return;
    const v = changes[TEAMS_KEY].newValue;
    teams = Array.isArray(v) ? (v as string[]) : DEFAULT_TEAMS;
    listeners.forEach((f) => f());
  });
}

/** 一覧を読み終えるまでは false（動かさない）。 */
export const teamAllowed = (domain: string): boolean => !!domain && !!teams && teams.includes(domain);
