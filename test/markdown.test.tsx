import { describe, expect, it } from 'vitest';
import type { ComponentChildren, VNode } from 'preact';
import { Markdown } from '../src/ui/Markdown';
import { joinComment, splitComment } from '../src/model/meta';

// 依存を増やさないための、試験用の最小の文字列化
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function render(n: ComponentChildren): string {
  if (n == null || typeof n === 'boolean') return '';
  if (Array.isArray(n)) return n.map(render).join('');
  if (typeof n !== 'object') return esc(String(n));
  const v = n as VNode<Record<string, unknown>>;
  if (typeof v.type === 'function') return render((v.type as (p: unknown) => ComponentChildren)(v.props));
  const { children, ...attrs } = v.props;
  const a = Object.entries(attrs).filter(([, x]) => typeof x === 'string').map(([k, x]) => ` ${k}="${esc(x as string)}"`).join('');
  return `<${v.type}${a}>${render(children as ComponentChildren)}</${v.type}>`;
}

describe('Markdown', () => {
  const html = (text: string) => render(<Markdown text={text} />);
  it('表を table にする。足りない列は空で埋め、表でない「|」はそのまま', () => {
    const h = html('| 項目 | 差額 |\n|---|---:|\n| 天板 | **+8万円** |\n| 食洗機 |\n\na | b');
    expect(h).toContain('<thead><tr><th>項目</th><th>差額</th></tr></thead>');
    expect(h).toContain('<tr><td>天板</td><td><strong>+8万円</strong></td></tr>');
    expect(h).toContain('<tr><td>食洗機</td><td></td></tr>');
    expect(h).toContain('<p>a | b</p>');
  });
  it('見出し・箇条書き・チェック・強調・リンクを要素にする', () => {
    const h = html('# 見出し\n\n- a\n- [x] 済み\n\n**太字** と `code` と [リンク](https://example.com)\nhttps://example.com/x');
    expect(h).toContain('<h3>見出し</h3>');
    expect(h).toContain('<li>a</li>');
    expect(h).toContain('type="checkbox"');
    expect(h).toContain('<strong>太字</strong>');
    expect(h).toContain('<code>code</code>');
    expect(h).toContain('href="https://example.com"');
    expect(h).toContain('href="https://example.com/x"');
  });
  it('HTML は文字のまま出し、javascript: のリンクは作らない', () => {
    const h = html('<img src=x onerror=alert(1)> [x](javascript:alert(1))');
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;img');
    expect(h).not.toContain('href="javascript');
  });
});

describe('メッセージの紐づけ', () => {
  it('備考の行に m として往復する', () => {
    const c = joinComment('メモ', { chat: 123, est: 2 });
    expect(c).toBe('メモ\n[st:{"h":2,"m":123}]');
    expect(splitComment(c).meta).toEqual({ est: 2, chat: 123 });
  });
});
