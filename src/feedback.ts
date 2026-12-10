import type { Fields } from './model/types';

/**
 * 要望・不具合の報告（GitHub の Issue フォーム）を開く URL。
 * フォームの欄の id と同じ名前の引数で、文字の欄に初期値を入れられる。
 * リポジトリは公開なので、入れるのは人・チーム・タスクが分からない情報だけ
 * （チーム名・ボードの URL・件名・人の名前・エラーの文は入れない）。
 */
export const REPO = 'https://github.com/Shunichi-Takeda/stock-tasks';
export const ISSUES_URL = `${REPO}/issues`;

export type FeedbackKind = 'bug' | 'feature';

export interface FeedbackContext {
  version: string;
  /** 開いていた画面の名前（ボード・カレンダー・ガント・分析） */
  screen: string;
  /** 完了を含めて表示しているか */
  closed: boolean;
  /** 表示中の件数 */
  shown: number;
  fields: Fields;
  userAgent: string;
}

const FIELD_NAMES: [keyof Fields, string][] = [['start', '開始日'], ['est', '予定工数'], ['act', '実績工数'], ['prio', '優先度'], ['cats', 'カテゴリ']];

/** UA から「Chrome 131 / macOS」のような要約を作る */
export function browserOf(ua: string): string {
  const chrome = ua.match(/Chrome\/(\d+)/)?.[1];
  const os = /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'その他';
  return `${chrome ? `Chrome ${chrome}` : 'ブラウザ不明'} / ${os}`;
}

export function envText(c: FeedbackContext): string {
  const on = FIELD_NAMES.filter(([k]) => c.fields[k]).map(([, n]) => n);
  const off = FIELD_NAMES.filter(([k]) => !c.fields[k]).map(([, n]) => n);
  return [
    browserOf(c.userAgent),
    `表示: ${c.screen}（${c.closed ? '完了を含める' : '完了を含めない'}）・表示中 ${c.shown} 件`,
    `項目: ${on.length ? `${on.join('・')} = 使う` : ''}${on.length && off.length ? ' / ' : ''}${off.length ? `${off.join('・')} = 使わない` : ''}`,
  ].join('\n');
}

export function feedbackUrl(kind: FeedbackKind, c: FeedbackContext): string {
  const q = new URLSearchParams({ template: `${kind}.yml`, version: c.version, screen: c.screen });
  if (kind === 'bug') q.set('env', envText(c));
  return `${ISSUES_URL}/new?${q.toString()}`;
}
