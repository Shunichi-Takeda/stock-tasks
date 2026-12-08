import { describe, expect, it } from 'vitest';
import { computeStats, groupOpen, headline, mondayOf } from '../src/model/stats';
import { decodeState, encodeState, DEFAULT_STATE } from '../src/model/filter';
import { joinComment, splitComment } from '../src/model/meta';
import { normalize } from '../src/ui/Markdown';
import type { Task } from '../src/model/types';

let seq = 0;
const task = (over: Partial<Task> = {}): Task => ({
  id: ++seq, title: `t${seq}`, note: '', stockStatus: 'open', status: 'open', deadline: null, deadlineTime: null,
  requesterId: 1, ownerIds: [1], starred: false, closedAt: null, createdAt: '2026-12-01T10:00:00+09:00', updatedAt: '2026-12-07T10:00:00+09:00',
  stockId: null, stockTitle: null, groupId: null, repeating: false, project: null, meta: {}, ...over,
} as Task);
// 2026-12-08 は火曜
const now = new Date(2026, 11, 8, 12, 0, 0);

describe('computeStats', () => {
  const tasks = [
    task({ deadline: '2026-12-05' }), // 期限切れ 3 日
    task({ deadline: '2026-12-08' }), // 今日
    task({ deadline: '2026-12-13' }), // 今週（日曜）
    task({ deadline: '2026-12-14' }), // 来週
    task({ updatedAt: '2026-11-01T10:00:00+09:00', meta: { est: 3 } }), // 動きなし
    task({ stockStatus: 'close', status: 'closed', closedAt: '2026-12-07T15:00:00+09:00' }), // 今週完了
    task({ stockStatus: 'close', status: 'closed', closedAt: '2026-12-03T15:00:00+09:00', createdAt: '2026-11-20T10:00:00+09:00' }), // 先週完了
  ];
  const s = computeStats(tasks, now);
  it('未完了・期限切れ・今週・動きなし・完了を数える', () => {
    expect([s.open, s.late, s.thisWeek, s.stale, s.doneThisWeek, s.doneLastWeek]).toEqual([5, 1, 2, 1, 1, 1]);
    expect(s.hours).toBe(3);
    expect(s.noDeadline).toBe(1);
  });
  it('先に見るタスクは、期限切れ → 今週（近い順）→ 動きなし', () => {
    expect(s.attention.map((a) => [a.reason, a.days])).toEqual([['late', 3], ['week', 0], ['week', 5], ['stale', 37]]);
  });
  it('週ごとの追加と完了（月曜始まり・8 週）', () => {
    expect(s.weeks).toHaveLength(8);
    expect(s.weeks[7].start).toBe('2026-12-07');
    expect(s.weeks[6]).toMatchObject({ start: '2026-11-30', added: 6, done: 1 });
    expect(mondayOf(new Date(2026, 11, 13)).getDate()).toBe(7);
  });
  it('まとめの一言は、期限切れを最優先に言う', () => {
    expect(headline(s).tone).toBe('bad');
    expect(headline(computeStats([task({ deadline: '2026-12-20' })], now)).tone).toBe('good');
  });
  it('担当者ごと・プロジェクトごとに分ける', () => {
    const g = groupOpen([task({ ownerIds: [1, 2], deadline: '2026-12-01' }), task({ ownerIds: [2] }), task({ ownerIds: [] })], now, (t) => (t.ownerIds.length ? t.ownerIds.map(String) : ['0']));
    expect(g.map((x) => [x.key, x.open, x.late])).toEqual([['2', 2, 1], ['1', 1, 1], ['0', 1, 0]]);
  });
});

describe('追加した項目', () => {
  it('親タスク・メッセージは備考の行に往復する', () => {
    const c = joinComment('', { parent: 12, chat: 5, chatMsg: 99, chatText: 'おはよう' });
    expect(c).toBe('[st:{"m":5,"mi":99,"mt":"おはよう","pa":12}]');
    expect(splitComment(c).meta).toEqual({ parent: 12, chat: 5, chatMsg: 99, chatText: 'おはよう' });
  });
  it('分析の対象は URL に載る', () => {
    const s = { ...DEFAULT_STATE, view: 'dash' as const, dash: 'j:or8ozt' };
    expect(decodeState(encodeState(s))).toMatchObject({ view: 'dash', dash: 'j:or8ozt' });
    expect(decodeState('#stock-tasks?v=dash&a=x')!.dash).toBe('');
  });
  it('文字のままの \\n は、表示のときだけ改行にする', () => {
    expect(normalize('概要\\n本文\\n\\n### 規模: 大')).toBe('概要\n本文\n\n### 規模: 大');
    expect(normalize('C:\\new\nfile')).toBe('C:\\new\nfile');
  });
});
