import { describe, expect, it } from 'vitest';
import { dueLabel, dueText, parseYmd, periodEnd, periodStart, ymd } from '../src/model/dates';
import { DEFAULT_STATE, decodeState, encodeState } from '../src/model/filter';
import { barOf, extent, ganttRows } from '../src/model/gantt';
import { joinComment, splitComment } from '../src/model/meta';
import { DEFAULT_CONFIG, type Config, type Member, type Task } from '../src/model/types';

let seq = 0;
const task = (over: Partial<Task> = {}): Task => ({
  id: ++seq, title: `t${seq}`, note: '', stockStatus: 'open', status: 'open', deadline: null, deadlineTime: null,
  requesterId: 1, ownerIds: [1], starred: false, closedAt: null, createdAt: '2026-12-01T10:00:00+09:00', updatedAt: '2026-12-07T10:00:00+09:00',
  stockId: null, stockTitle: null, groupId: null, repeating: false, project: null, meta: {}, ...over,
} as Task);
// 2026-12-08 は火曜
const today = '2026-12-08';
const now = parseYmd(today);
const end = (p: 'w' | 'm', d: string) => ymd(periodEnd(p, parseYmd(d)));

describe('おおざっぱな期日', () => {
  it('週は金曜、月は月末を期限日にする', () => {
    expect(end('w', '2026-12-08')).toBe('2026-12-11');
    expect(end('w', '2026-12-11')).toBe('2026-12-11');
    // 土日に選んだら、次の金曜
    expect(end('w', '2026-12-12')).toBe('2026-12-18');
    expect(end('w', '2026-12-13')).toBe('2026-12-18');
    expect(end('m', '2026-12-08')).toBe('2026-12-31');
    expect(end('m', '2027-02-10')).toBe('2027-02-28');
  });
  it('期間の始まりは、週なら月曜、月なら1日', () => {
    expect(ymd(periodStart('w', parseYmd('2026-12-11')))).toBe('2026-12-07');
    expect(ymd(periodStart('m', parseYmd('2026-12-31')))).toBe('2026-12-01');
  });
  it('今週中・来週中・今月中・来月中と、それより先の呼び方', () => {
    expect(dueLabel('2026-12-11', 'w', now)).toBe('今週中');
    expect(dueLabel('2026-12-18', 'w', now)).toBe('来週中');
    expect(dueLabel('2026-12-25', 'w', now)).toBe('12/21 の週');
    expect(dueLabel('2026-12-31', 'm', now)).toBe('今月中');
    expect(dueLabel('2027-01-31', 'm', now)).toBe('来月中');
    expect(dueLabel('2027-03-31', 'm', now)).toBe('2027年3 月中'); // 年をまたぐときは年も出す
  });
  it('粗さが無ければ、日付をそのまま出す', () => {
    expect(dueText('2026-12-11', undefined, now)).toBe('12/11');
    expect(dueText('2026-12-11', 'w', now)).toBe('今週中');
  });
  it('備考に入れて往復できる', () => {
    const c = joinComment('メモ', { due: 'w' });
    expect(c).toBe('メモ\n[st:{"dp":"w"}]');
    expect(splitComment(c).meta).toEqual({ due: 'w' });
    expect(splitComment('[st:{"dp":"x"}]').meta.due).toBeUndefined();
  });
});

describe('ガントの棒', () => {
  it('日付が無ければ描かない', () => {
    expect(barOf(task(), today)).toBeNull();
  });
  it('開始日と期限日があれば、その間の棒', () => {
    const b = barOf(task({ deadline: '2026-12-15', meta: { start: '2026-12-09' } }), today)!;
    expect(b.solid).toEqual({ from: '2026-12-09', to: '2026-12-15' });
    expect(b.late).toBeUndefined();
    expect(extent(b)).toEqual({ from: '2026-12-09', to: '2026-12-15' });
  });
  it('期限日だけなら、その日の印', () => {
    expect(barOf(task({ deadline: '2026-12-15' }), today)!.milestone).toBe('2026-12-15');
  });
  it('開始日だけなら、その日だけの棒', () => {
    expect(barOf(task({ meta: { start: '2026-12-09' } }), today)!.solid).toEqual({ from: '2026-12-09', to: '2026-12-09' });
  });
  it('期限を過ぎていれば、翌日から今日までが遅れ。完了なら遅れにしない', () => {
    expect(barOf(task({ deadline: '2026-12-04' }), today)!.late).toEqual({ from: '2026-12-05', to: today });
    expect(barOf(task({ deadline: '2026-12-04', stockStatus: 'close' }), today)!.late).toBeUndefined();
    expect(barOf(task({ deadline: today }), today)!.late).toBeUndefined();
  });
  it('今週中は、月曜〜金曜が点線の部分。開始日が前の週なら、そこまでは実線', () => {
    expect(barOf(task({ deadline: '2026-12-11', meta: { due: 'w' } }), today)).toEqual({ done: false, fuzzy: { from: '2026-12-07', to: '2026-12-11' } });
    const b = barOf(task({ deadline: '2026-12-11', meta: { due: 'w', start: '2026-12-02' } }), today)!;
    expect(b.solid).toEqual({ from: '2026-12-02', to: '2026-12-06' });
    expect(b.fuzzy).toEqual({ from: '2026-12-07', to: '2026-12-11' });
    expect(extent(b)).toEqual({ from: '2026-12-02', to: '2026-12-11' });
    // 週の途中から始めるなら、点線はそこから
    expect(barOf(task({ deadline: '2026-12-11', meta: { due: 'w', start: '2026-12-09' } }), today)!.fuzzy).toEqual({ from: '2026-12-09', to: '2026-12-11' });
  });
  it('粗い期限は、期間が終わるまで遅れにしない', () => {
    expect(barOf(task({ deadline: '2026-12-11', meta: { due: 'w' } }), '2026-12-11')!.late).toBeUndefined();
    expect(barOf(task({ deadline: '2026-12-11', meta: { due: 'w' } }), '2026-12-14')!.late).toEqual({ from: '2026-12-12', to: '2026-12-14' });
  });
  it('期限日より後の開始日は、無いものとして扱う', () => {
    expect(barOf(task({ deadline: '2026-12-10', meta: { start: '2026-12-20' } }), today)!.milestone).toBe('2026-12-10');
  });
});

describe('ガントの行', () => {
  const config: Config = { ...DEFAULT_CONFIG, projects: [{ id: 'p1', name: '甲', color: '#111' }, { id: 'p2', name: '乙', color: '#222' }] } as Config;
  const members = [{ id: 2, name: '二' }, { id: 1, name: '一' }] as Member[];
  const parent = task({ project: 'p1', deadline: '2026-12-20', meta: { start: '2026-12-10' } });
  const child = task({ project: 'p1', deadline: '2026-12-12', meta: { parent: parent.id } });
  const early = task({ project: 'p1', deadline: '2026-12-04', ownerIds: [2] });
  const other = task({ project: 'p2', deadline: '2026-12-09', ownerIds: [] });
  const none = task({ project: null, meta: { start: '2026-12-09' }, ownerIds: [7] });
  const undatedTask = task({ project: 'p1' });
  const all = [parent, child, early, other, none, undatedTask];

  it('プロジェクトごとに、始まる日の早い順、親のすぐ下に子', () => {
    const { rows, undated } = ganttRows(all, config, members, 'proj', today);
    expect(undated).toEqual([undatedTask]);
    expect(rows.map((r) => (r.kind === 'group' ? `[${r.label} ${r.count}/${r.late}]` : `${r.depth}:${r.task.id}`))).toEqual([
      '[甲 3/1]', `0:${early.id}`, `0:${parent.id}`, `1:${child.id}`,
      '[乙 1/0]', `0:${other.id}`,
      '[（プロジェクトなし） 1/0]', `0:${none.id}`,
    ]);
  });
  it('担当者ごとは、渡した人の並びの順。担当者なしと、一覧に居ない人も落とさない', () => {
    const { rows } = ganttRows(all, config, members, 'owner', today);
    expect(rows.filter((r) => r.kind === 'group').map((r) => r.kind === 'group' && r.label)).toEqual(['二', '一', '（担当者なし）', '#7']);
  });
});

describe('ガントと URL', () => {
  it('まとめ方と幅が URL に残る', () => {
    const s = { ...DEFAULT_STATE, view: 'gantt' as const, gBy: 'owner' as const, gScale: 'q' as const, date: '2026-12-07' };
    expect(decodeState(encodeState(s))).toEqual(s);
    expect(decodeState(encodeState({ ...DEFAULT_STATE, view: 'gantt' }))!.gScale).toBe('m');
  });
});
