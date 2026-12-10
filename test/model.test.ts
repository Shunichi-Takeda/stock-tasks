import { describe, expect, it } from 'vitest';
import { exportRows, importRows } from '../src/io/exchange';
import { parseCsv, toCsv } from '../src/io/csv';
import { monthAnchor, monthGrid, normalizeDate, parseYmd, weekGrid, weekMonth, weekStart, ymd } from '../src/model/dates';
import { DEFAULT_STATE, applyFilter, decodeState, detailCount, encodeState, purposeOf, purposePatch } from '../src/model/filter';
import { joinComment, resolveStatus, splitComment, toTask } from '../src/model/meta';
import { DEFAULT_CONFIG, type StockTask } from '../src/model/types';

const stock = (o: Partial<StockTask>): StockTask => ({
  id: 1, stock_id: null, title: 't', comment: null, status: 'open', deadline: null, deadline_time: null,
  requester_id: 9, owners: [], is_stared: false, closed_at: null, ...o,
});

describe('備考への埋め込み', () => {
  it('往復しても備考と拡張項目が変わらない', () => {
    const meta = { status: 'doing', start: '2026-12-08', est: 4.5, prio: 'high', cats: ['api'], src: 'PROJ-1' };
    const c = joinComment('1行目\n2行目 {x}', meta);
    expect(c.split('\n').length).toBe(3);
    expect(splitComment(c)).toEqual({ note: '1行目\n2行目 {x}', meta });
  });
  it('部署も往復する（壊れた値は捨てる）', () => {
    expect(splitComment(joinComment('', { dept: 12 })).meta).toEqual({ dept: 12 });
    expect(splitComment('[st:{"dt":"x"}]').meta).toEqual({});
  });
  it('拡張項目が無ければ行を足さない', () => {
    expect(joinComment('メモ', {})).toBe('メモ');
    expect(joinComment('', { est: 0 })).toBe('[st:{"h":0}]');
  });
  it('壊れた行は備考として残す', () => {
    expect(splitComment('a\n[st:{oops}]')).toEqual({ note: 'a\n[st:{oops}]', meta: {} });
  });
  it('Stock 側の完了・再開を優先する', () => {
    expect(resolveStatus('close', 'doing', DEFAULT_CONFIG.base)).toBe('closed');
    expect(resolveStatus('open', 'closed', DEFAULT_CONFIG.base)).toBe('open');
    expect(resolveStatus('open', 'resolved', DEFAULT_CONFIG.base)).toBe('resolved');
    expect(resolveStatus('open', '消したid', DEFAULT_CONFIG.base)).toBe('open');
  });
});

describe('フィルターと URL', () => {
  it('URL から同じ状態に戻る', () => {
    const s = {
      ...DEFAULT_STATE, view: 'cal' as const, owners: [3, 'me' as const, 0], statuses: ['doing'], priorities: ['high'],
      categories: ['api'], folders: [12], q: '検索 語&=', closed: true, calMode: 'week' as const, date: '2026-12-07', task: 55,
    };
    expect(decodeState(encodeState(s))).toEqual(s);
  });
  it('担当者が空（全員）も URL に残る', () => {
    expect(decodeState(encodeState({ ...DEFAULT_STATE, owners: [] }))!.owners).toEqual([]);
  });
  it('用途（自分の担当・頼まれた・頼んだ・すべて）と期限切れで絞る', () => {
    const tasks = [
      toTask(stock({ id: 1, owners: [{ id: 7 }], requester_id: 7, deadline: '2026-12-01' }), DEFAULT_CONFIG), // 自分で作った自分の
      toTask(stock({ id: 2, owners: [{ id: 7 }], requester_id: 9 }), DEFAULT_CONFIG), // 頼まれた
      toTask(stock({ id: 3, owners: [{ id: 8 }], requester_id: 7, deadline: '2026-12-09' }), DEFAULT_CONFIG), // 頼んだ
      toTask(stock({ id: 4, owners: [{ id: 8 }], requester_id: 9, deadline: '2026-12-10' }), DEFAULT_CONFIG), // 関係ない
    ];
    const ids = (p: Parameters<typeof purposePatch>[0], late = false) =>
      applyFilter(tasks, { ...DEFAULT_STATE, ...purposePatch(p), late }, 7, null, '2026-12-10').map((t) => t.id);
    expect(ids('mine')).toEqual([1, 2]);
    expect(ids('got')).toEqual([2]);
    expect(ids('gave')).toEqual([3]);
    expect(ids('all')).toEqual([1, 2, 3, 4]);
    expect(ids('all', true)).toEqual([1, 3]);
    for (const p of ['mine', 'got', 'gave', 'all'] as const) {
      const s = { ...DEFAULT_STATE, ...purposePatch(p), late: true };
      expect(purposeOf(s)).toBe(p);
      expect(decodeState(encodeState(s))).toMatchObject({ who: s.who, late: true });
    }
  });
  it('詳しく絞った条件を数える', () => {
    expect(detailCount(DEFAULT_STATE)).toBe(0);
    expect(detailCount({ ...DEFAULT_STATE, ...purposePatch('got'), statuses: ['a'], q: 'x' })).toBe(2);
    // 用途に当たらない担当者は数える
    expect(purposeOf({ ...DEFAULT_STATE, owners: [8] })).toBe('');
    expect(detailCount({ ...DEFAULT_STATE, owners: [8] })).toBe(1);
  });
  it('他のハッシュは無視する', () => {
    expect(decodeState('#other')).toBeNull();
  });
  it('絞り込む', () => {
    const tasks = [
      toTask(stock({ id: 1, owners: [{ id: 7 }], comment: joinComment('', { prio: 'high', cats: ['a'] }) }), DEFAULT_CONFIG),
      toTask(stock({ id: 2, owners: [], status: 'close' }), DEFAULT_CONFIG),
      toTask(stock({ id: 3, owners: [{ id: 8 }], stock: { id: 5, group_id: 12, title: 'ノート' } }), DEFAULT_CONFIG),
    ];
    const ids = (s: Partial<typeof DEFAULT_STATE>) => applyFilter(tasks, { ...DEFAULT_STATE, ...s }, 7).map((t) => t.id);
    expect(ids({})).toEqual([1]);
    expect(ids({ owners: [] })).toEqual([1, 3]);
    expect(ids({ owners: [], closed: true })).toEqual([1, 2, 3]);
    expect(ids({ owners: [0], closed: true })).toEqual([2]);
    expect(ids({ owners: [], folders: [12] })).toEqual([3]);
    expect(ids({ owners: [], priorities: ['high'], categories: ['a'] })).toEqual([1]);
    expect(ids({ owners: [], q: 'ノート' })).toEqual([3]);
  });
  it('担当者の「自分」には、自分の部署に割り当てたタスクも出す', () => {
    const tasks = [
      toTask(stock({ id: 1, owners: [{ id: 7 }] }), DEFAULT_CONFIG),
      toTask(stock({ id: 2, owners: [], comment: joinComment('', { dept: 3 }) }), DEFAULT_CONFIG),
      toTask(stock({ id: 3, owners: [{ id: 8 }], comment: joinComment('', { dept: 4 }) }), DEFAULT_CONFIG),
      toTask(stock({ id: 4, owners: [{ id: 8 }, { id: 7 }] }), DEFAULT_CONFIG),
    ];
    const ids = (s: Partial<typeof DEFAULT_STATE>, dept?: number | null) => applyFilter(tasks, { ...DEFAULT_STATE, ...s }, 7, dept).map((t) => t.id);
    expect(ids({}, 3)).toEqual([1, 2, 4]);
    // 部署が無い人・部署を読めないときは、担当のものだけ
    expect(ids({}, null)).toEqual([1, 4]);
    // 他の人で絞るときは、部署では足さない
    expect(ids({ owners: [8] }, 3)).toEqual([3, 4]);
    expect(ids({ owners: [0] }, 3)).toEqual([2]);
  });
});

describe('日付', () => {
  it('月表示は月曜始まりの週単位', () => {
    const g = monthGrid(parseYmd('2026-12-07'));
    expect(ymd(g[0])).toBe('2026-11-30');
    expect(ymd(g[g.length - 1])).toBe('2027-01-03');
    expect(g.length % 7).toBe(0);
    expect(weekGrid(parseYmd('2026-12-13')).map(ymd)[0]).toBe('2026-12-07');
  });
  it('週の並び: 日曜始まり・平日のみ', () => {
    // 2026-12-13 は日曜
    expect(weekGrid(parseYmd('2026-12-13'), 'sun').map(ymd)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(weekGrid(parseYmd('2026-12-13'), 'wd').map(ymd)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(ymd(weekStart(parseYmd('2026-12-13')))).toBe('2026-12-07');
  });
  it('月表示でいちばん上に出す週と、その週が何月の週か', () => {
    // 2026-12-01 は火曜
    expect(ymd(monthAnchor(parseYmd('2026-12-20')))).toBe('2026-11-30');
    expect(ymd(monthAnchor(parseYmd('2026-12-20'), 'sun'))).toBe('2026-11-29');
    expect(weekMonth(parseYmd('2026-11-30'))).toBe('2026-12');
    expect(weekMonth(parseYmd('2026-11-23'))).toBe('2026-11');
    // 2026-08-01 は土曜。平日のみでは、1日を含む週に8月の日が出ないので次の週
    expect(ymd(monthAnchor(parseYmd('2026-08-15'), 'wd'))).toBe('2026-08-03');
    expect(weekMonth(parseYmd('2026-07-27'), 'wd')).toBe('2026-07');
    expect(ymd(monthAnchor(parseYmd('2026-08-15'), 'mon'))).toBe('2026-07-27');
  });
  it('書き方の違う日付を読む', () => {
    expect(normalizeDate('2026/1/5')).toBe('2026-01-05');
    expect(normalizeDate('2026-12-07 10:00')).toBe('2026-12-07');
    expect(normalizeDate('07/Dec/26 3:00 PM')).toBe('2026-12-07');
    expect(normalizeDate('')).toBe('');
    expect(normalizeDate('なし')).toBe('');
  });
});

describe('CSV', () => {
  it('引用符・改行・カンマを往復する', () => {
    const rows = [['a', 'b,c', 'd"e', '1\n2']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  it('Backlog の書き出しを読む', () => {
    const csv = toCsv([
      ['ID', 'キー', '件名', '詳細', '状態', '優先度', 'カテゴリー名', '担当者', '開始日', '期限日', '予定時間', '実績時間'],
      [1, 'NAREKAN_DEV-1', '件名A', '詳細\n2行', '処理中', '高', 'API,画面', '武田', '2026/12/01', '2026/12/10', '8', '2.5'],
    ]);
    const { format, rows, unknown } = importRows(csv);
    expect(format).toBe('backlog');
    expect(unknown).toEqual(['ID']);
    expect(rows[0]).toEqual({
      key: 'NAREKAN_DEV-1', project: '', projectKey: 'NAREKAN_DEV', title: '件名A', description: '詳細\n2行', status: '処理中', priority: '高',
      categories: ['API', '画面'], assignee: '武田', start: '2026-12-01', due: '2026-12-10', est: 8, act: 2.5,
    });
  });
  it('JIRA の書き出しを読む（工数は秒、Labels は複数列）', () => {
    const csv = toCsv([
      ['Summary', 'Issue key', 'Status', 'Priority', 'Assignee', 'Due date', 'Original Estimate', 'Labels', 'Labels', 'Description'],
      ['S', 'PROJ-2', 'In Progress', 'High', 'takeda', '10/Dec/26 12:00 AM', '14400', 'api', 'ui', 'd'],
    ]);
    const { format, rows } = importRows(csv);
    expect(format).toBe('jira');
    expect(rows[0]).toMatchObject({ key: 'PROJ-2', status: 'In Progress', due: '2026-12-10', est: 4, categories: ['api', 'ui'] });
  });
  it('書き出したものを読み戻せる', () => {
    const row = {
      key: 'STOCK-1', project: 'P', projectKey: '', title: 'T', description: 'D', status: '未対応', priority: '中', categories: ['x'], assignee: 'a',
      start: '2026-12-01', due: '2026-12-02', est: 1.5, act: null,
    };
    expect(importRows(exportRows([row], 'backlog')).rows[0]).toEqual(row);
    expect(importRows(exportRows([row], 'jira')).rows[0]).toEqual(row);
  });
});

import { planInsert, sortColumn } from '../src/model/order';

describe('列の中の並び順', () => {
  const mk = (id: number, rank?: number, deadline: string | null = null) =>
    toTask(stock({ id, deadline, comment: joinComment('', { rank }) }), DEFAULT_CONFIG);
  it('並び順のあるものが上、無いものは期限順', () => {
    const list = [mk(1, undefined, '2026-12-20'), mk(2, 2048), mk(3, undefined, '2026-12-10'), mk(4, 1024)];
    expect(sortColumn(list).map((t) => t.id)).toEqual([4, 2, 3, 1]);
  });
  it('並び順のあるカードの間に入れる', () => {
    expect(planInsert([mk(1, 1024), mk(2, 2048)], 1, 9)).toEqual([{ id: 9, rank: 1536 }]);
    expect(planInsert([mk(1, 1024), mk(2, 2048)], 0, 9)).toEqual([{ id: 9, rank: 0 }]);
    expect(planInsert([mk(1, 1024), mk(2, 2048)], 2, 9)).toEqual([{ id: 9, rank: 3072 }]);
    expect(planInsert([], 0, 9)).toEqual([{ id: 9, rank: 0 }]);
  });
  it('上に並び順の無いカードがあれば、それらにも振る', () => {
    const col = [mk(1, 1024), mk(2), mk(3), mk(4)];
    const w = planInsert(col, 3, 9);
    expect(w).toEqual([{ id: 2, rank: 2048 }, { id: 3, rank: 3072 }, { id: 9, rank: 4096 }]);
    // 書いたあとの並びが、意図した順になる
    const ranks = new Map(w.map((x) => [x.id, x.rank]));
    const after = [...col, mk(9)].map((t) => mk(t.id, ranks.get(t.id) ?? t.meta.rank));
    expect(sortColumn(after).map((t) => t.id)).toEqual([1, 2, 3, 9, 4]);
  });
  it('並び順は備考の行に往復する', () => {
    expect(splitComment(joinComment('a', { rank: 1536.5 })).meta.rank).toBe(1536.5);
  });
});

import { resolveProject } from '../src/model/meta';
import { planImport } from '../src/io/plan';
import { NO_PROJECT } from '../src/model/filter';

describe('プロジェクト', () => {
  const cfg = { ...DEFAULT_CONFIG, projects: [{ id: 'p1', name: 'Stock開発', color: '#000', key: 'STOCK_DEV' }, { id: 'p2', name: '社内', color: '#111' }] };
  it('明示を優先し、無ければキーの頭で決める', () => {
    expect(resolveProject({ proj: 'p2', src: 'STOCK_DEV-3' }, cfg)).toBe('p2');
    expect(resolveProject({ src: 'STOCK_DEV-3' }, cfg)).toBe('p1');
    expect(resolveProject({ src: 'OTHER-3' }, cfg)).toBeNull();
    expect(resolveProject({ proj: 'gone' }, cfg)).toBeNull();
  });
  it('備考の行と URL に載る', () => {
    expect(splitComment(joinComment('n', { proj: 'p2' })).meta.proj).toBe('p2');
    const s = { ...DEFAULT_STATE, projects: ['p1', NO_PROJECT] };
    expect(decodeState(encodeState(s))!.projects).toEqual(['p1', NO_PROJECT]);
  });
  it('プロジェクトで絞り込める（なしも選べる）', () => {
    const mk = (id: number, comment: string) =>
      toTask({ id, stock_id: null, title: 't', comment, status: 'open', deadline: null, deadline_time: null, requester_id: 1, owners: [], is_stared: false, closed_at: null }, cfg);
    const tasks = [mk(1, joinComment('', { src: 'STOCK_DEV-1' })), mk(2, joinComment('', { proj: 'p2' })), mk(3, '')];
    const f = (projects: string[]) => applyFilter(tasks, { ...DEFAULT_STATE, owners: [], projects }, 1).map((t) => t.id);
    expect(f(['p1'])).toEqual([1]);
    expect(f(['p2', NO_PROJECT])).toEqual([2, 3]);
    expect(f([])).toEqual([1, 2, 3]);
  });
  it('取り込みで、キーの頭からプロジェクトを作る・既存に入れる', () => {
    const row = (key: string, project: string) => ({ key, project, projectKey: key.replace(/-\d+$/, ''), title: 't', description: '', status: '未対応', priority: '', categories: [], assignee: '', start: '', due: '', est: null, act: null });
    let n = 0;
    const plan = planImport([row('STOCK_DEV-9', 'Stock開発'), row('NEW-1', '新規'), row('NEW-2', '新規')], cfg, [], true, () => `id${++n}`);
    expect(plan.tasks.map((t) => t.meta.proj)).toEqual(['p1', 'id1', 'id1']);
    expect(plan.added.projects).toEqual(['新規']);
    expect(plan.config.projects[2]).toMatchObject({ name: '新規', key: 'NEW' });
  });
});

import { mergedScheme, schemeOf } from '../src/model/scheme';
import { globalJson, parseGlobal, parseProject, projectJson } from '../src/store';

describe('プロジェクトごとの設定', () => {
  const own = {
    statuses: [
      { id: 'open', name: '未対応', color: '#000', closed: false },
      { id: 'rev', name: 'レビュー中', color: '#000', closed: false },
      { id: 'closed', name: '完了（本番デプロイ済み）', color: '#000', closed: true },
    ],
    priorities: [],
    categories: [{ id: 'c1', name: 'API', color: '#000' }],
  };
  const cfg = { ...DEFAULT_CONFIG, projects: [{ id: 'p1', name: 'A', color: '#000', key: 'AAA' }, { id: 'p2', name: 'B', color: '#000' }], schemes: { p1: own } };
  const mk = (comment: string, status: 'open' | 'close' = 'open') =>
    toTask({ id: 1, stock_id: null, title: 't', comment, status, deadline: null, deadline_time: null, requester_id: 1, owners: [], is_stared: false, closed_at: null }, cfg);

  it('プロジェクトの一式を使い、持たないプロジェクトは共通を使う', () => {
    expect(schemeOf(cfg, 'p1')).toBe(own);
    expect(schemeOf(cfg, 'p2')).toBe(cfg.base);
    expect(schemeOf(cfg, null)).toBe(cfg.base);
  });
  it('ステータスは、タスクのプロジェクトの一式で決める', () => {
    expect(mk(joinComment('', { proj: 'p1', status: 'rev' })).status).toBe('rev');
    // 共通には無いステータスは、先頭の未完了に入る
    expect(mk(joinComment('', { status: 'rev' })).status).toBe('open');
    // p1 に無い「処理中」も同じ
    expect(mk(joinComment('', { src: 'AAA-1', status: 'doing' })).status).toBe('open');
  });
  it('まとめて見るときは id でまとめ、1つだけのときは設定した並びのまま', () => {
    expect(mergedScheme(cfg, []).statuses.map((s) => s.id)).toEqual(['open', 'doing', 'resolved', 'rev', 'closed']);
    expect(mergedScheme(cfg, ['p1'])).toBe(own);
    expect(mergedScheme(cfg, ['p1']).categories.map((c) => c.id)).toEqual(['c1']);
  });
  it('使わない項目は、画面では無いものとして扱う', () => {
    const off = { ...cfg, fields: { ...cfg.fields, est: false, prio: false } };
    const t = toTask({ id: 1, stock_id: null, title: 't', comment: joinComment('', { est: 3, prio: 'high', start: '2026-12-01' }), status: 'open', deadline: null, deadline_time: null, requester_id: 1, owners: [], is_stared: false, closed_at: null }, off);
    expect(t.meta).toEqual({ start: '2026-12-01' });
  });
  it('全体用とプロジェクト用に分けて保存し、読み戻せる', () => {
    const g = parseGlobal(globalJson(cfg))!;
    expect(g.projects.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(g.base).toEqual(cfg.base);
    expect('schemes' in g).toBe(false);
    expect(parseProject(projectJson(cfg, 'p1'))).toEqual({ project: 'p1', scheme: own });
    expect(parseProject(globalJson(cfg))).toBeNull();
  });
  it('旧形式（1件に全部）の設定は、共通の一式として引き継ぐ', () => {
    const old = JSON.stringify({ version: 1, ...DEFAULT_CONFIG.base, projects: [{ id: 'x', name: 'X', color: '#000' }] });
    const g = parseGlobal(old)!;
    expect(g.base.statuses.length).toBe(4);
    expect(g.projects[0].id).toBe('x');
    expect(g.fields.est).toBe(true);
  });
  it('取り込みは、行のプロジェクトの一式に突き合わせる（括弧の前の名前でも合う）', () => {
    const row = (key: string, status: string) => ({ key, project: '', projectKey: key.replace(/-\d+$/, ''), title: 't', description: '', status, priority: '', categories: [], assignee: '', start: '', due: '', est: null, act: null });
    let n = 0;
    const plan = planImport([row('AAA-1', '完了'), row('AAA-2', '検証中'), row('ZZZ-1', '処理中')], cfg, [], true, () => `id${++n}`);
    expect(plan.tasks[0].status).toBe('closed');
    // 名前を変えた初期ステータスにも、Backlog の名前で入る
    const renamed = { ...cfg, schemes: { p1: { ...own, statuses: own.statuses.map((x) => (x.id === 'closed' ? { ...x, name: '本番デプロイ済み' } : x)) } } };
    const p2 = planImport([row('AAA-1', '完了')], renamed, [], true, () => 'n');
    expect(p2.tasks[0].status).toBe('closed');
    expect(p2.added.statuses).toEqual([]);
    expect(plan.config.schemes.p1.statuses.map((s) => s.name)).toContain('検証中');
    expect(plan.config.base.statuses.map((s) => s.name)).not.toContain('検証中');
    // 新しいプロジェクトは共通を写して作る
    const z = plan.config.projects.find((p) => p.key === 'ZZZ')!;
    expect(plan.tasks[2]).toMatchObject({ status: 'doing', meta: { proj: z.id } });
    expect(plan.config.schemes[z.id].statuses.length).toBe(4);
    // 元の設定は書き換えない
    expect(cfg.schemes.p1.statuses.length).toBe(3);
  });
});
