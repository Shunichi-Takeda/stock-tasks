import type { Member } from './types';

export interface ChatGroupLike { id: number; name: string; userIds: number[]; updatedAt: string | null }
export interface NamedGroup { id: number; name: string; updatedAt: string | null }

/** グループの呼び名。名前が無ければ、自分以外のメンバーの名前を並べる（Stock の画面と同じ見え方） */
export function groupName(g: ChatGroupLike, members: Member[], myId: number): string {
  if (g.name.trim()) return g.name.trim();
  const names = g.userIds.filter((id) => id !== myId).map((id) => members.find((m) => m.id === id)?.name).filter(Boolean);
  return names.length ? names.join('・') : '（自分だけのメッセージ）';
}

/** 言葉（空白区切りは、すべて含むもの）でグループを絞る。最近動いた順に limit 件まで */
export function filterGroups(groups: ChatGroupLike[], q: string, members: Member[], myId: number, limit = 8): NamedGroup[] {
  const words = q.toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
  if (!words.length) return [];
  return groups
    .map((g) => ({ id: g.id, name: groupName(g, members, myId), updatedAt: g.updatedAt }))
    .filter((g) => words.every((w) => g.name.toLowerCase().includes(w)))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .slice(0, limit);
}
