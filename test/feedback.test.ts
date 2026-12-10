import { describe, expect, it } from 'vitest';
import { browserOf, envText, feedbackUrl, type FeedbackContext } from '../src/feedback';
import { ALL_FIELDS } from '../src/model/types';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ctx: FeedbackContext = { version: '0.1.3', screen: 'ボード', closed: false, shown: 75, fields: { ...ALL_FIELDS, act: false }, userAgent: UA };

describe('要望・不具合のフォームの URL', () => {
  it('ブラウザと OS を要約する', () => {
    expect(browserOf(UA)).toBe('Chrome 131 / macOS');
    expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.1 Safari/537.36')).toBe('Chrome 130 / Windows');
  });
  it('環境の要約', () => {
    expect(envText(ctx)).toBe('Chrome 131 / macOS\n表示: ボード（完了を含めない）・表示中 75 件\n項目: 開始日・予定工数・優先度・カテゴリ = 使う / 実績工数 = 使わない');
  });
  it('不具合は版・画面・環境を入れ、要望は版・画面だけ', () => {
    const bug = new URL(feedbackUrl('bug', ctx));
    expect(bug.origin + bug.pathname).toBe('https://github.com/Shunichi-Takeda/stock-tasks/issues/new');
    expect(Object.fromEntries(bug.searchParams)).toEqual({ template: 'bug.yml', version: '0.1.3', screen: 'ボード', env: envText(ctx) });
    const feat = new URL(feedbackUrl('feature', ctx));
    expect([...feat.searchParams.keys()]).toEqual(['template', 'version', 'screen']);
  });
  it('チーム名・ボードの URL は入れない', () => {
    const url = decodeURIComponent(feedbackUrl('bug', ctx));
    expect(url).not.toMatch(/stock-app\.jp|teams|linklive|stock-tasks\?/);
  });
});
