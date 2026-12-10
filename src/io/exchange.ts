import { normalizeDate } from '../model/dates';
import { keyPrefix } from '../model/meta';
import { schemeOf } from '../model/scheme';
import type { Config, Member, Task } from '../model/types';
import { parseCsv, toCsv } from './csv';

export type Format = 'backlog' | 'jira';

/** Backlog・JIRA とやり取りするときの中立な1行。名前は表示名のまま持つ。 */
export interface Row {
  key: string;
  /** プロジェクト名（無ければ空） */
  project: string;
  /** プロジェクトのキー（無ければ課題キーの頭） */
  projectKey: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  categories: string[];
  assignee: string;
  start: string;
  due: string;
  est: number | null;
  act: number | null;
}

type Field = keyof Row;

/** 列名の対応。Backlog（日本語・英語）と JIRA（英語・日本語）の書き出しに出てくる名前。小文字で比べる。 */
const ALIASES: Record<Field, string[]> = {
  key: ['キー', 'key', 'issue key', '課題キー'],
  project: ['プロジェクト名', 'project name', 'プロジェクト', 'project'],
  projectKey: ['プロジェクトキー', 'project key'],
  title: ['件名', 'subject', 'summary', '要約', 'タイトル', 'title'],
  description: ['詳細', 'description', '説明'],
  status: ['状態', 'status', 'ステータス'],
  priority: ['優先度', 'priority'],
  categories: ['カテゴリー名', 'カテゴリー', 'カテゴリ', 'category name', 'category', 'labels', 'ラベル', 'component/s', 'components', 'コンポーネント'],
  assignee: ['担当者', 'assignee'],
  start: ['開始日', 'start date', 'custom field (start date)', 'カスタムフィールド (start date)'],
  due: ['期限日', 'due date', '期限', '期日'],
  est: ['予定時間', 'estimated hours', 'original estimate', '初期見積り', '初期見積もり', 'σ original estimate'],
  act: ['実績時間', 'actual hours', 'time spent', '消費時間', '作業時間'],
};

/** JIRA は工数を秒で書き出す。 */
const SECONDS_HEADERS = ['original estimate', '初期見積り', '初期見積もり', 'σ original estimate', 'time spent', '消費時間', '作業時間'];

const num = (s: string): number | null => {
  const v = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
};

export function detectFormat(header: string[]): Format {
  const h = header.map((x) => x.trim().toLowerCase());
  return h.includes('summary') || h.includes('issue key') || h.includes('要約') ? 'jira' : 'backlog';
}

export function importRows(csvText: string): { format: Format; rows: Row[]; unknown: string[] } {
  const table = parseCsv(csvText);
  if (table.length === 0) return { format: 'backlog', rows: [], unknown: [] };
  const header = table[0].map((x) => x.trim());
  const lower = header.map((x) => x.toLowerCase());
  const format = detectFormat(header);

  // 列 → 項目。JIRA は Labels のように同じ名前の列が複数並ぶので、項目ごとに列を配列で持つ
  const cols: Partial<Record<Field, number[]>> = {};
  const used = new Set<number>();
  (Object.keys(ALIASES) as Field[]).forEach((f) => {
    for (const alias of ALIASES[f]) {
      const idx = lower.map((h, i) => (h === alias ? i : -1)).filter((i) => i >= 0);
      if (idx.length) {
        cols[f] = idx;
        idx.forEach((i) => used.add(i));
        break;
      }
    }
  });

  const get = (r: string[], f: Field) => (cols[f] ? (r[cols[f]![0]] ?? '').trim() : '');
  const hours = (r: string[], f: 'est' | 'act') => {
    const c = cols[f]?.[0];
    if (c == null) return null;
    const v = num(r[c] ?? '');
    if (v == null) return null;
    return SECONDS_HEADERS.includes(lower[c]) ? Math.round((v / 3600) * 100) / 100 : v;
  };

  const rows = table
    .slice(1)
    .map((r): Row => ({
      key: get(r, 'key'),
      project: get(r, 'project'),
      // STOCK-<id> は、この拡張が書き出すときに付ける仮のキーなので、プロジェクトのキーとはみなさない
      projectKey: get(r, 'projectKey') || (/^STOCK-\d+$/.test(get(r, 'key')) ? '' : keyPrefix(get(r, 'key'))),
      title: get(r, 'title'),
      description: get(r, 'description'),
      status: get(r, 'status'),
      priority: get(r, 'priority'),
      categories: (cols.categories ?? [])
        .flatMap((c) => (r[c] ?? '').split(/[,、]/))
        .map((x) => x.trim())
        .filter(Boolean),
      assignee: get(r, 'assignee'),
      start: normalizeDate(get(r, 'start')),
      due: normalizeDate(get(r, 'due')),
      est: hours(r, 'est'),
      act: hours(r, 'act'),
    }))
    .filter((r) => r.title);

  return { format, rows, unknown: header.filter((_, i) => !used.has(i)) };
}

export function taskToRow(t: Task, config: Config, members: Map<number, Member>): Row {
  const name = (defs: { id: string; name: string }[], id?: string) => defs.find((d) => d.id === id)?.name ?? '';
  const s = schemeOf(config, t.project);
  return {
    key: t.meta.src ?? `STOCK-${t.id}`,
    project: config.projects.find((p) => p.id === t.project)?.name ?? '',
    projectKey: config.projects.find((p) => p.id === t.project)?.key ?? '',
    title: t.title,
    description: t.note,
    status: name(s.statuses, t.status),
    priority: name(s.priorities, t.meta.prio),
    categories: (t.meta.cats ?? []).map((c) => name(s.categories, c)).filter(Boolean),
    assignee: t.ownerIds.map((id) => members.get(id)?.name ?? '').filter(Boolean).join('、'),
    start: t.meta.start ?? '',
    due: t.deadline ?? '',
    est: t.meta.est ?? null,
    act: null, // 実績工数は画面から外したので書き出さない（列は形式に合わせて残す）
  };
}

export function exportRows(rows: Row[], format: Format): string {
  if (format === 'jira') {
    // JIRA の CSV インポーターにそのまま通せる列名。工数は秒
    const sec = (h: number | null) => (h == null ? '' : Math.round(h * 3600));
    return toCsv([
      ['Summary', 'Issue key', 'Project name', 'Project key', 'Status', 'Priority', 'Assignee', 'Labels', 'Start date', 'Due date', 'Original Estimate', 'Time Spent', 'Description'],
      ...rows.map((r) => [
        r.title, r.key, r.project, r.projectKey, r.status, r.priority, r.assignee,
        // JIRA のラベルは空白を含められない
        r.categories.map((c) => c.replace(/\s+/g, '_')).join(' '),
        r.start, r.due, sec(r.est), sec(r.act), r.description,
      ]),
    ]);
  }
  // Backlog の課題一覧の書き出しと同じ列名（一括登録のシートにも貼れる並び）
  const d = (s: string) => s.replace(/-/g, '/');
  return toCsv([
    ['プロジェクト名', 'キー', '件名', '詳細', '状態', '優先度', 'カテゴリー名', '担当者', '開始日', '期限日', '予定時間', '実績時間'],
    ...rows.map((r) => [
      r.project, r.key, r.title, r.description, r.status, r.priority, r.categories.join(','), r.assignee,
      d(r.start), d(r.due), r.est ?? '', r.act ?? '',
    ]),
  ]);
}
