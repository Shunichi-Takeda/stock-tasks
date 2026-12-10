import { describe, expect, it } from 'vitest';
import { changedOnly, mergeConfig, overwritten } from '../src/model/merge';
import { DEFAULT_CONFIG, type Config, type Task } from '../src/model/types';

const task = (over: Partial<Task> = {}): Task => ({
  id: 1, title: '見積', note: 'メモ', stockStatus: 'open', status: 'open', deadline: '2026-12-10', deadlineTime: null,
  requesterId: 1, ownerIds: [1, 2], starred: false, closedAt: null, createdAt: null, updatedAt: null, stockId: null,
  stockTitle: null, groupId: null, repeating: false, project: null, meta: { est: 4, cats: ['a', 'b'] }, ...over,
} as Task);

describe('changedOnly', () => {
  it('開いたときと同じ値の項目は外し、変えた項目だけ残す', () => {
    const p = changedOnly(
      { title: '見積', note: 'メモ', status: 'open', deadline: '2026-12-10', ownerIds: [2, 1], meta: { est: 4, cats: ['b', 'a'], prio: 'high', start: undefined } },
      task(),
    );
    expect(p).toEqual({ meta: { prio: 'high' } });
  });
  it('消した項目（undefined）は、変えた項目として残す', () => {
    const p = changedOnly({ deadline: null, meta: { est: undefined } }, task());
    expect(p.deadline).toBeNull();
    expect('est' in p.meta!).toBe(true);
  });
});

describe('overwritten', () => {
  it('自分が変えた項目を他の人も別の値に変えていたら、その名前を返す', () => {
    const base = task();
    const now = task({ title: '見積（改）', meta: { est: 8, cats: ['a', 'b'] } });
    expect(overwritten({ title: '見積2', meta: { est: 6 } }, base, now)).toEqual(['件名', '予定工数']);
    // 他の人が変えたのが別の項目なら、何も返さない
    expect(overwritten({ note: '追記' }, base, now)).toEqual([]);
    // 同じ値に変えていたら、上書きではない
    expect(overwritten({ title: '見積（改）' }, base, now)).toEqual([]);
  });
});

describe('mergeConfig', () => {
  const st = (id: string, closed = false) => ({ id, name: id, color: '#000', closed });
  const base: Config = {
    ...DEFAULT_CONFIG,
    projects: [{ id: 'p1', name: 'A', color: '#111' }, { id: 'p2', name: 'B', color: '#222' }],
    schemes: { p1: { ...DEFAULT_CONFIG.base }, p2: { ...DEFAULT_CONFIG.base } },
  };
  it('別々の所を変えたら、両方が残る', () => {
    const mine: Config = { ...base, schemes: { ...base.schemes, p1: { ...base.schemes.p1, statuses: [st('x'), st('y', true)] } } };
    const theirs: Config = {
      ...base,
      fields: { ...base.fields, est: false },
      projects: [...base.projects, { id: 'p3', name: 'C', color: '#333' }],
      schemes: { ...base.schemes, p2: { ...base.schemes.p2, categories: [{ id: 'c1', name: 'c1', color: '#000' }] }, p3: { ...DEFAULT_CONFIG.base } },
    };
    const out = mergeConfig(base, mine, theirs);
    expect(out.schemes.p1.statuses.map((s) => s.id)).toEqual(['x', 'y']);
    expect(out.schemes.p2.categories.map((c) => c.id)).toEqual(['c1']);
    expect(out.fields.est).toBe(false);
    expect(out.projects.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(out.schemes.p3).toBeTruthy();
  });
  it('自分が消したプロジェクトは消え、他の人が名前を変えたものはその名前になる。同じ所は自分の内容', () => {
    const mine: Config = { ...base, projects: [{ id: 'p1', name: 'A', color: '#111' }], fields: { ...base.fields, est: false } };
    const theirs: Config = { ...base, projects: [{ id: 'p1', name: 'A2', color: '#111' }, base.projects[1]], fields: { ...base.fields, est: true } };
    const out = mergeConfig(base, mine, theirs);
    expect(out.projects).toEqual([{ id: 'p1', name: 'A2', color: '#111' }]);
    expect(out.fields.est).toBe(false);
    expect(Object.keys(out.schemes)).toEqual(['p1']);
  });
  it('何も変えていなければ、今の設定のまま', () => {
    const theirs: Config = { ...base, projects: [base.projects[1], base.projects[0]] };
    expect(mergeConfig(base, base, theirs)).toEqual(theirs);
  });
});
