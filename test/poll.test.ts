import { describe, expect, it } from 'vitest';
import { POLL, pollInterval, shouldPoll } from '../src/poll';
import { firstMore } from '../src/stock/api';

const MIN = 60_000;

describe('定期読み込みの間隔', () => {
  it('操作しているあいだは 1 分ごと', () => {
    expect(pollInterval(0)).toBe(MIN);
    expect(pollInterval(4 * MIN)).toBe(MIN);
  });
  it('5 分操作が無ければ 5 分ごと、30 分で止める', () => {
    expect(pollInterval(5 * MIN)).toBe(POLL.idle);
    expect(pollInterval(29 * MIN)).toBe(POLL.idle);
    expect(pollInterval(30 * MIN)).toBeNull();
  });
  it('前回の読み込みから間隔が経っていれば読む', () => {
    const now = 100 * MIN;
    expect(shouldPoll(now, now, now - MIN)).toBe(true);
    expect(shouldPoll(now, now, now - MIN + 1)).toBe(false);
    // 操作が無いまま 10 分: 5 分経っていなければ読まない
    expect(shouldPoll(now, now - 10 * MIN, now - 2 * MIN)).toBe(false);
    expect(shouldPoll(now, now - 10 * MIN, now - 5 * MIN)).toBe(true);
    // 30 分操作が無ければ、どれだけ経っても読まない
    expect(shouldPoll(now, now - 30 * MIN, 0)).toBe(false);
  });
});

describe('一覧を何件の枠で取り始めるか', () => {
  it('前回の件数が分からなければ 500 件枠から', () => {
    expect(firstMore(3000)).toBe(9);
    expect(firstMore(100)).toBe(1);
  });
  it('前回の件数より少し広い枠で 1 回で取り切る', () => {
    // 2,449 件 → 2,694 件以上の枠（2,700 件）
    expect(50 + 50 * firstMore(3000, 2449)).toBe(2700);
    // 少ないときは 100 件の余裕
    expect(50 + 50 * firstMore(3000, 120)).toBe(250);
    expect(firstMore(3000, 0)).toBe(1);
  });
  it('上限は超えない', () => {
    expect(50 + 50 * firstMore(3000, 2900)).toBe(3000);
    expect(50 + 50 * firstMore(500, 480)).toBe(500);
  });
});
