import { describe, expect, it } from 'vitest';
import { groupMembers, orderMembers } from '../src/model/members';
import { mergeConfig } from '../src/model/merge';
import { mergedScheme } from '../src/model/scheme';
import { DEFAULT_CONFIG, type Config, type Member } from '../src/model/types';
import { parseProject, projectJson } from '../src/store';

const departments = [{ id: 1, name: '開発' }, { id: 2, name: 'CS' }, { id: 3, name: 'インターン' }];
const m = (id: number, name: string, deptId: number | null): Member => ({ id, name, avatarUrl: null, deptId });
const members = [m(10, '青木', 3), m(11, '伊藤', 2), m(12, '上田', 1), m(13, '江口', null), m(14, '小川', 1)];

describe('優先する部署の順に並べる', () => {
  it('並べていなければ、分けずにそのまま', () => {
    expect(groupMembers(members, departments, undefined)).toEqual([{ id: null, label: '', members }]);
    expect(groupMembers(members, departments, [])).toHaveLength(1);
  });

  it('並べた部署を上から順に出し、残りは「その他」にまとめる', () => {
    const g = groupMembers(members, departments, [2, 1]);
    expect(g.map((x) => x.label)).toEqual(['CS', '開発', 'その他']);
    expect(g.map((x) => x.members.map((y) => y.name))).toEqual([['伊藤'], ['上田', '小川'], ['青木', '江口']]);
    expect(orderMembers(members, departments, [2, 1]).map((x) => x.id)).toEqual([11, 12, 14, 10, 13]);
  });

  it('もう無い部署・人のいない部署・重なりは飛ばす', () => {
    const g = groupMembers(members.filter((x) => x.deptId !== 2), departments, [99, 2, 1, 1]);
    expect(g.map((x) => x.label)).toEqual(['開発', 'その他']);
    // 並べた部署が全部もう無いなら、分けない
    expect(groupMembers(members, departments, [99])).toEqual([{ id: null, label: '', members }]);
  });

  it('全員が並べた部署に入っていれば「その他」は出さない', () => {
    expect(groupMembers(members.filter((x) => x.deptId === 1), departments, [1]).map((x) => x.label)).toEqual(['開発']);
  });
});

describe('優先する部署の保存と突き合わせ', () => {
  const cfg = (depts?: number[]): Config => ({
    ...DEFAULT_CONFIG,
    projects: [{ id: 'p1', name: 'Stock開発', color: '#000' }],
    schemes: { p1: { ...DEFAULT_CONFIG.base, ...(depts ? { depts } : {}) } },
  });

  it('プロジェクトの設定に入れて読み戻せる。空なら項目ごと持たない', () => {
    expect(parseProject(projectJson(cfg([2, 1]), 'p1'))?.scheme.depts).toEqual([2, 1]);
    expect(projectJson(cfg([]), 'p1')).not.toContain('depts');
    expect(parseProject(projectJson(cfg(), 'p1'))?.scheme.depts).toBeUndefined();
  });

  it('自分が変えていなければ他の人の並びを残し、変えていれば自分の並びにする', () => {
    expect(mergeConfig(cfg([1]), cfg([1]), cfg([2, 1])).schemes.p1.depts).toEqual([2, 1]);
    expect(mergeConfig(cfg([1]), cfg([1]), cfg()).schemes.p1.depts).toBeUndefined();
    expect(mergeConfig(cfg([1]), cfg([1, 3]), cfg([2, 1])).schemes.p1.depts).toEqual([1, 3]);
  });

  it('カレンダーの週の並びも、プロジェクトの設定に入れて読み戻せる', () => {
    const c: Config = { ...cfg(), schemes: { p1: { ...DEFAULT_CONFIG.base, cal: 'wd' } } };
    expect(parseProject(projectJson(c, 'p1'))?.scheme.cal).toBe('wd');
    expect(parseProject(projectJson(cfg(), 'p1'))?.scheme.cal).toBeUndefined();
    expect(mergedScheme(c, ['p1']).cal).toBe('wd');
    expect(mergedScheme(c, []).cal).toBe('wd');
    expect(mergeConfig(cfg(), cfg(), c).schemes.p1.cal).toBe('wd');
  });
  it('複数のプロジェクトをまとめて見るときは、プロジェクトの順に足し合わせる', () => {
    const c: Config = {
      ...DEFAULT_CONFIG,
      projects: [{ id: 'p1', name: 'A', color: '#000' }, { id: 'p2', name: 'B', color: '#000' }],
      schemes: { p1: { ...DEFAULT_CONFIG.base, depts: [1, 2] }, p2: { ...DEFAULT_CONFIG.base, depts: [2, 3] } },
    };
    expect(mergedScheme(c, ['p1', 'p2']).depts).toEqual([1, 2, 3]);
    expect(mergedScheme(c, ['p2']).depts).toEqual([2, 3]);
  });
});
