import { describe, expect, it } from 'vitest';
import { filterGroups, groupName } from '../src/model/chatGroups';
import type { Member } from '../src/model/types';

const members = [{ id: 1, name: '自分 太郎' }, { id: 2, name: '青山 みどり' }, { id: 3, name: '石川 大地' }] as Member[];
const groups = [
  { id: 10, name: '現場連絡', userIds: [1, 2], updatedAt: '2026-12-01T10:00:00+09:00' },
  { id: 11, name: '', userIds: [1, 2, 3], updatedAt: '2026-12-05T10:00:00+09:00' },
  { id: 12, name: '現場 写真 Share', userIds: [1], updatedAt: '2026-12-07T10:00:00+09:00' },
  { id: 13, name: '', userIds: [1], updatedAt: null },
];

describe('メッセージグループ', () => {
  it('名前が無ければ、自分以外のメンバーの名前で呼ぶ', () => {
    expect(groupName(groups[0], members, 1)).toBe('現場連絡');
    expect(groupName(groups[1], members, 1)).toBe('青山 みどり・石川 大地');
    expect(groupName(groups[3], members, 1)).toBe('（自分だけのメッセージ）');
  });
  it('名前でもメンバーの名前でも探せる。最近動いた順', () => {
    expect(filterGroups(groups, '現場', members, 1).map((g) => g.id)).toEqual([12, 10]);
    expect(filterGroups(groups, '青山', members, 1).map((g) => g.id)).toEqual([11]);
    expect(filterGroups(groups, '現場　share', members, 1).map((g) => g.id)).toEqual([12]);
    expect(filterGroups(groups, '  ', members, 1)).toEqual([]);
    expect(filterGroups(groups, '現場', members, 1, 1).map((g) => g.id)).toEqual([12]);
  });
});
