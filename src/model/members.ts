import type { Department, Member } from './types';

export interface MemberGroup {
  /** 部署の id。部署で分けないとき・「その他」は null */
  id: number | null;
  /** 見出し。部署で分けないときは空 */
  label: string;
  members: Member[];
}

/**
 * 担当者などの選択肢を、優先する部署の順に並べる。
 * depts＝優先して出す部署の id（上から順）。並べた部署の人を部署ごとに先に出し、残りは「その他」にまとめて後ろに出す。
 * depts が空（または、どの部署ももう無い）なら、分けずにそのまま返す。人のいない部署の見出しは出さない。
 */
export function groupMembers(members: Member[], departments: Department[], depts: number[] | undefined): MemberGroup[] {
  const names = new Map(departments.map((d) => [d.id, d.name]));
  const order = [...new Set(depts ?? [])].filter((id) => names.has(id));
  if (!order.length) return [{ id: null, label: '', members }];
  const groups: MemberGroup[] = order
    .map((id) => ({ id, label: names.get(id)!, members: members.filter((m) => m.deptId === id) }))
    .filter((g) => g.members.length);
  const rest = members.filter((m) => m.deptId == null || !order.includes(m.deptId));
  if (rest.length) groups.push({ id: null, label: 'その他', members: rest });
  return groups;
}

export const orderMembers = (members: Member[], departments: Department[], depts: number[] | undefined): Member[] =>
  groupMembers(members, departments, depts).flatMap((g) => g.members);
