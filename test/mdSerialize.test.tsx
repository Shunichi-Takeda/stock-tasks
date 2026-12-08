import { describe, expect, it } from 'vitest';
import type { ComponentChildren, VNode } from 'preact';
import { Markdown } from '../src/ui/Markdown';
import { toMarkdown, type MdNode } from '../src/ui/mdSerialize';

// 表示用の要素（VNode）を、DOM の代わりの最小の形にする
function nodes(n: ComponentChildren): MdNode[] {
  if (n == null || typeof n === 'boolean') return [];
  if (Array.isArray(n)) return n.flatMap(nodes);
  if (typeof n !== 'object') return [{ nodeType: 3, nodeName: '#text', childNodes: [], textContent: String(n) }];
  const v = n as VNode<Record<string, unknown>>;
  if (typeof v.type === 'function') return nodes((v.type as (p: unknown) => ComponentChildren)(v.props));
  const { children, style, checked, ...attrs } = v.props;
  const childNodes = nodes(children as ComponentChildren);
  return [{
    nodeType: 1, nodeName: String(v.type).toUpperCase(), childNodes,
    textContent: childNodes.map((c) => c.textContent ?? '').join(''),
    getAttribute: (k) => (typeof attrs[k] === 'string' ? (attrs[k] as string) : null),
    style: style as { marginLeft?: string } | undefined,
    checked: !!checked,
  }];
}
const el = (name: string, ...kids: (MdNode | string)[]): MdNode => {
  const childNodes = kids.map((k) => (typeof k === 'string' ? { nodeType: 3, nodeName: '#text', childNodes: [], textContent: k } : k));
  return { nodeType: 1, nodeName: name, childNodes, textContent: childNodes.map((c) => c.textContent ?? '').join('') };
};
// Markdown が返す <div class="md"> の中身を、編集欄の中身として渡す
const round = (text: string) => toMarkdown(nodes(<Markdown text={text} />)[0]);

describe('マークダウン表示の編集内容を Markdown に戻す', () => {
  it('表示したものを戻すと、同じ Markdown になる', () => {
    const text = [
      '# 決めること',
      '- 天板の素材\n  - 人工大理石\n- [x] 食洗機を **入れる**\n- [ ] 吊り戸棚',
      '1. 見積\n2. 発注',
      '| 項目 | 差額 |\n|---|---|\n| 天板 | +8万円 |',
      '> 引用です',
      '```\ncode\n```',
      '---',
      '文中の `code` と *斜体* と ~~消し~~ と [リンク](https://example.com) と https://example.com/x\n2 行目',
    ].join('\n\n');
    expect(round(text)).toBe(text);
  });

  it('編集中にブラウザが作る要素も受ける（<div> の改行、<b>、じかに打った文字）', () => {
    const root = el('DIV', 'じかに打った行', el('DIV', '次の行 ', el('B', '太字 ')), el('DIV', el('BR')), el('P', '1 行目', el('BR'), '2 行目'));
    expect(toMarkdown(root)).toBe('じかに打った行\n\n次の行 **太字** \n\n1 行目\n2 行目');
  });

  it('空の見出し・空の箇条書きの行は残さない。表の中の | は全角にする', () => {
    expect(toMarkdown(el('DIV', el('H3', ''), el('UL'), el('TABLE', el('TR', el('TD', 'a|b')))))).toBe('| a｜b |\n|---|');
  });
});
