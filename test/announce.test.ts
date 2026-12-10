import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Announcer, messageOf, type Dest, type Seen } from '../src/announce';
import { DEFAULT_STATE, applyFilter, decodeState, encodeState } from '../src/model/filter';
import { changedOnly, mergeConfig } from '../src/model/merge';
import { chatMode, noteMode } from '../src/model/scheme';
import { DEFAULT_CONFIG, type Task } from '../src/model/types';

const s = (status: string, start = '', closed = false): Seen => ({ status, start, closed });
const now = new Date(2026, 11, 8);

describe('ノートに知らせる文面', () => {
  it('1 件のタスクは、件名と変えた項目', () => {
    expect(messageOf([{ title: '見積もり', first: s('未対応', '2026-12-01'), last: s('処理中', '2026-12-08') }], now)).toBe(
      'タスク「見積もり」を更新しました\n・状態: 未対応 → 処理中\n・開始日: 12/1 → 12/8',
    );
  });
  it('複数のタスクは、1 件にまとめる。変わっていないものは載せない', () => {
    expect(
      messageOf([
        { title: 'A', first: s('未対応'), last: s('処理中') },
        { title: 'B', first: s('未対応', ''), last: s('未対応', '2027-01-05') },
        { title: 'C', first: s('未対応'), last: s('未対応') },
      ], now),
    ).toBe('タスク 2 件を更新しました\n・「A」 状態: 未対応 → 処理中\n・「B」 開始日: なし → 2027/1/5');
  });
  it('完了・再開は Stock が知らせるので載せない', () => {
    expect(messageOf([{ title: 'A', first: s('処理中'), last: s('完了', '', true) }], now)).toBeNull();
    expect(messageOf([{ title: 'A', first: s('完了', '', true), last: s('未対応') }], now)).toBeNull();
  });
});



describe('まとめて投稿する', () => {
  beforeEach(() => vi.useFakeTimers({ now }));
  afterEach(() => vi.useRealTimers());
  const setup = () => {
    const sent: [number, string][] = [];
    const mentions: number[][] = [];
    const dests: Dest[] = [];
    const a = new Announcer(async (d, m, ids) => void (sent.push([d.id, m]), mentions.push(ids), dests.push(d)), 30_000, 120_000);
    return { a, sent, mentions, dests };
  };

  it('続けて変えても、手が止まってから 1 件だけ。最初の値と最後の値を比べる', async () => {
    const { a, sent } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    await vi.advanceTimersByTimeAsync(20_000);
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('処理中'), after: s('処理済み') });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([[10, 'タスク「A」を更新しました\n・状態: 未対応 → 処理済み']]);
  });
  it('元に戻したら投稿しない', async () => {
    const { a, sent } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('処理中'), after: s('未対応') });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toEqual([]);
    expect(a.pending).toBe(0);
  });
  it('同じノートのタスクは 1 件に、別のノートは別々に', async () => {
    const { a, sent } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: '親', to: [2], withChanges: true, withClose: false, before: s('未対応', '2026-12-01'), after: s('未対応', '2026-12-03') });
    a.record({ taskId: 2, dest: { kind: 'note', id: 10 }, title: '子', to: [3], withChanges: true, withClose: false, before: s('未対応', '2026-12-02'), after: s('未対応', '2026-12-04') });
    a.record({ taskId: 3, dest: { kind: 'note', id: 11 }, title: '別', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sent.map(([id]) => id).sort()).toEqual([10, 11]);
    expect(sent.find(([id]) => id === 10)![1]).toBe('タスク 2 件を更新しました\n・「親」 開始日: 12/1 → 12/3\n・「子」 開始日: 12/2 → 12/4');
  });
  it('変え続けていても、最初の変更から 2 分で投稿する', async () => {
    const { a, sent } = setup();
    for (let i = 0; i < 7; i++) {
      a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('未対応', `2026-12-0${i + 1}`), after: s('未対応', `2026-12-0${i + 2}`) });
      await vi.advanceTimersByTimeAsync(20_000);
    }
    expect(sent.length).toBe(1);
    expect(sent[0][1]).toContain('開始日: 12/1 → ');
  });
  it('画面を離れるときは、すぐに投稿する', async () => {
    const { a, sent } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: 'A', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    await a.flushAll();
    expect(sent.length).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent.length).toBe(1);
  });
  it('宛先をまとめてメンションする', async () => {
    const { a, mentions } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: '親', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 2, dest: { kind: 'note', id: 10 }, title: '子', to: [3], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 3, dest: { kind: 'note', id: 10 }, title: '孫', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    await a.flushAll();
    expect(mentions).toEqual([[2, 3]]);
  });
  it('宛先がいないタスクは知らせない', async () => {
    const { a, sent } = setup();
    a.record({ taskId: 1, dest: { kind: 'note', id: 10 }, title: '自分', to: [], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 2, dest: { kind: 'note', id: 11 }, title: 'なし', to: [], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 3, dest: { kind: 'note', id: 12 }, title: '他', to: [2], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    a.record({ taskId: 4, dest: { kind: 'note', id: 12 }, title: '自分2', to: [], withChanges: true, withClose: false, before: s('未対応'), after: s('処理中') });
    await a.flushAll();
    expect(sent).toEqual([[12, 'タスク「他」を更新しました\n・状態: 未対応 → 処理中']]);
  });
});

describe('依頼者', () => {
  const task = (o: Partial<Task>): Task => ({
    id: 1, title: 't', note: '', stockStatus: 'open', status: 'open', deadline: null, deadlineTime: null,
    requesterId: 1, ownerIds: [1], starred: false, closedAt: null, createdAt: null, updatedAt: null, stockId: null,
    stockTitle: null, groupId: null, repeating: false, project: null, meta: {}, ...o,
  });
  it('誰からの依頼かで絞れる。URL にも残る', () => {
    const tasks = [task({ id: 1, requesterId: 1 }), task({ id: 2, requesterId: 2 }), task({ id: 3, requesterId: null })];
    const st = { ...DEFAULT_STATE, owners: [], requesters: ['me' as const, 0] };
    expect(applyFilter(tasks, st, 1).map((t) => t.id)).toEqual([1, 3]);
    expect(applyFilter(tasks, { ...st, requesters: [2] }, 1).map((t) => t.id)).toEqual([2]);
    expect(decodeState(encodeState(st))!.requesters).toEqual(['me', 0]);
    expect(decodeState(encodeState(DEFAULT_STATE))!.requesters).toEqual([]);
  });
  it('変えていなければ書かない', () => {
    expect(changedOnly({ requesterId: 1 }, task({}))).toEqual({});
    expect(changedOnly({ requesterId: 2 }, task({}))).toEqual({ requesterId: 2 });
  });
});

describe('知らせの範囲の突き合わせ', () => {
  it('自分が変えたら自分の値、他の人が変えていたらその値。旧設定の post: false は「知らせない」', () => {
    const base = DEFAULT_CONFIG;
    const off = { ...base, base: { ...base.base, notifyNote: 'off' as const } };
    const legacy = { ...base, base: { ...base.base, post: false } };
    expect(noteMode(mergeConfig(base, off, base).base)).toBe('off');
    expect(noteMode(mergeConfig(base, base, off).base)).toBe('off');
    expect(noteMode(mergeConfig(off, base, off).base)).toBe('all');
    expect(noteMode(mergeConfig(base, base, legacy).base)).toBe('off');
    expect(chatMode(mergeConfig(base, base, base).base)).toBe('close');
    expect(mergeConfig(base, base, base).base).not.toHaveProperty('notifyChat');
  });
});

import { memberColor } from '../src/model/colors';
describe('色分け', () => {
  it('人の色は id から決まり、近い id でも離れた色になる', () => {
    expect(memberColor(101)).toBe(memberColor(101));
    const hue = (id: number) => Number(memberColor(id).match(/hsl\((\d+)/)![1]);
    for (let id = 100; id < 130; id++) {
      const d = Math.abs(hue(id) - hue(id + 1));
      expect(Math.min(d, 360 - d)).toBeGreaterThan(60);
    }
  });
});

describe('メッセージへの知らせ', () => {
  beforeEach(() => vi.useFakeTimers({ now }));
  afterEach(() => vi.useRealTimers());
  const chat = (reply?: number): Dest => ({ kind: 'chat', id: 50, reply });
  it('作成・完了・再開を知らせ、メッセージへの返信にする', async () => {
    const sent: [Dest, string][] = [];
    const a = new Announcer(async (d, m) => void sent.push([d, m]));
    a.record({ taskId: 1, dest: chat(9), title: 'A', to: [2], withChanges: false, withClose: true, before: null, after: s('未対応') });
    await a.flushAll();
    a.record({ taskId: 1, dest: chat(9), title: 'A', to: [2], withChanges: false, withClose: true, before: s('処理中'), after: s('完了', '', true) });
    await a.flushAll();
    a.record({ taskId: 1, dest: chat(9), title: 'A', to: [2], withChanges: false, withClose: true, before: s('完了', '', true), after: s('未対応') });
    await a.flushAll();
    expect(sent).toEqual([
      [chat(9), 'タスク「A」を作成しました'],
      [chat(9), 'タスク「A」を完了しました'],
      [chat(9), 'タスク「A」を対応中に戻しました'],
    ]);
  });
  it('作成・完了時のみなら、状態の変更は知らせない。すべてなら知らせる', async () => {
    const sent: string[] = [];
    const a = new Announcer(async (_d, m) => void sent.push(m));
    a.record({ taskId: 1, dest: chat(), title: 'A', to: [2], withChanges: false, withClose: true, before: s('未対応'), after: s('処理中') });
    await a.flushAll();
    expect(sent).toEqual([]);
    a.record({ taskId: 1, dest: chat(), title: 'A', to: [2], withChanges: true, withClose: true, before: s('未対応'), after: s('処理中') });
    await a.flushAll();
    expect(sent).toEqual(['タスク「A」を更新しました\n・状態: 未対応 → 処理中']);
  });
  it('違うメッセージに付いたタスクをまとめたときは、返信にしない', async () => {
    const sent: Dest[] = [];
    const a = new Announcer(async (d) => void sent.push(d));
    a.record({ taskId: 1, dest: chat(9), title: 'A', to: [2], withChanges: false, withClose: true, before: s('処理中'), after: s('完了', '', true) });
    a.record({ taskId: 2, dest: chat(8), title: 'B', to: [3], withChanges: false, withClose: true, before: s('処理中'), after: s('完了', '', true) });
    await a.flushAll();
    expect(sent).toEqual([{ kind: 'chat', id: 50, reply: undefined }]);
  });
  it('完了を複数まとめると、件数で書く', () => {
    expect(messageOf([
      { title: 'A', first: s('処理中'), last: s('完了', '', true), withClose: true },
      { title: 'B', first: s('処理中'), last: s('完了', '', true), withClose: true },
    ], now)).toBe('タスク 2 件を完了しました\n・「A」\n・「B」');
  });
});

import { defaultPrio } from '../src/model/scheme';
describe('新しいタスクの優先度', () => {
  it('「中」があればそれ、無ければ指定なし', () => {
    expect(defaultPrio(DEFAULT_CONFIG.base)).toBe('mid');
    expect(defaultPrio({ ...DEFAULT_CONFIG.base, priorities: [{ id: 'a', name: '急ぎ', color: '#000' }] })).toBe('');
  });
});

import { sortColumn, topRank } from '../src/model/order';
describe('完了の枠に放り込んだカード', () => {
  it('列のいちばん上に来て、後から放り込んだものほど上', () => {
    const mk = (id: number, rank?: number) => ({ id, deadline: null, meta: rank == null ? {} : { rank } }) as unknown as Task;
    const list = sortColumn([mk(1, 0), mk(2, -2048), mk(3), mk(4, topRank(1_796_870_000_000)), mk(5, topRank(1_796_870_060_000))]);
    expect(list.map((t) => t.id)).toEqual([5, 4, 2, 1, 3]);
  });
});
