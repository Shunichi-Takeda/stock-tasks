/**
 * マークダウン表示のまま編集した内容（DOM）を、Markdown の文字に戻す。Markdown.tsx の表示と対になる。
 * 編集中にブラウザが作る要素（改行の <div>・<br>、太字の <b> など）も受ける。
 * 試験で DOM なしに使えるよう、要る所だけの形（MdNode）で受ける。
 */
export interface MdNode {
  nodeType: number;
  nodeName: string;
  childNodes: ArrayLike<MdNode>;
  textContent: string | null;
  getAttribute?: (name: string) => string | null;
  style?: { marginLeft?: string };
  checked?: boolean;
}

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE']);
const kids = (n: MdNode): MdNode[] => Array.from(n.childNodes);
const wrap = (mark: string, s: string) => {
  // 前後の空白は記号の外に出す（「** 太字**」は太字にならない）
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s;
};

function inlineOf(n: MdNode): string {
  if (n.nodeType === 3) return (n.textContent ?? '').replace(/ /g, ' ');
  if (n.nodeType !== 1) return '';
  const inner = () => kids(n).map(inlineOf).join('');
  switch (n.nodeName) {
    case 'BR': return '\n';
    case 'INPUT': return '';
    case 'STRONG': case 'B': return wrap('**', inner());
    case 'EM': case 'I': return wrap('*', inner());
    case 'DEL': case 'S': case 'STRIKE': return wrap('~~', inner());
    case 'CODE': return n.textContent ? `\`${n.textContent}\`` : '';
    case 'A': {
      const href = n.getAttribute?.('href') ?? '';
      const text = inner();
      return !href || text === href ? text : `[${text}](${href})`;
    }
    default: return inner();
  }
}

const line = (n: MdNode) => inlineOf(n).replace(/\n+$/, '');

function listOf(n: MdNode, indent: number): string[] {
  const ordered = n.nodeName === 'OL';
  const out: string[] = [];
  let no = 0;
  for (const li of kids(n)) {
    if (li.nodeType !== 1) continue;
    if (li.nodeName === 'UL' || li.nodeName === 'OL') {
      out.push(...listOf(li, indent + 1));
      continue;
    }
    const own = kids(li).filter((c) => c.nodeName !== 'UL' && c.nodeName !== 'OL');
    const box = own.find((c) => c.nodeName === 'INPUT');
    const depth = indent + Math.round((parseFloat(li.style?.marginLeft ?? '') || 0) / 18);
    const text = own.map(inlineOf).join('').replace(/\n+$/, '').replace(/\n/g, ' ');
    out.push(`${'  '.repeat(depth)}${ordered ? `${++no}.` : '-'} ${box ? `[${box.checked ? 'x' : ' '}] ` : ''}${text.replace(/^\s+/, '')}`);
    for (const c of kids(li)) if (c.nodeName === 'UL' || c.nodeName === 'OL') out.push(...listOf(c, depth + 1));
  }
  return out;
}

function tableOf(n: MdNode): string {
  const rows: MdNode[] = [];
  const walk = (x: MdNode) => kids(x).forEach((c) => (c.nodeName === 'TR' ? rows.push(c) : c.nodeType === 1 && walk(c)));
  walk(n);
  const cells = rows.map((r) => kids(r).filter((c) => c.nodeName === 'TH' || c.nodeName === 'TD').map((c) => line(c).replace(/\n/g, ' ').replace(/\|/g, '｜').trim()));
  if (!cells.length) return '';
  const width = Math.max(...cells.map((r) => r.length));
  const row = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [row(cells[0]), `|${'---|'.repeat(width)}`, ...cells.slice(1).map(row)].join('\n');
}

function blocksOf(root: MdNode): string[] {
  const out: string[] = [];
  let run: MdNode[] = [];
  const flush = () => {
    const text = run.map(inlineOf).join('').replace(/^\n+|\n+$/g, '');
    if (text.trim()) out.push(text);
    run = [];
  };
  for (const n of kids(root)) {
    if (n.nodeType !== 1 || !BLOCKS.has(n.nodeName)) {
      run.push(n);
      continue;
    }
    flush();
    const name = n.nodeName;
    if (/^H[1-6]$/.test(name)) {
      const text = line(n).replace(/\n/g, ' ');
      // 表示は # を h3 から割り当てている
      if (text.trim()) out.push(`${'#'.repeat(Math.max(1, Number(name[1]) - 2))} ${text}`);
    } else if (name === 'UL' || name === 'OL') {
      const l = listOf(n, 0);
      if (l.length) out.push(l.join('\n'));
    } else if (name === 'BLOCKQUOTE') {
      const inner = toMarkdown(n);
      if (inner) out.push(inner.split('\n').map((x) => (x ? `> ${x}` : '>')).join('\n'));
    } else if (name === 'PRE') {
      out.push(`\`\`\`\n${(n.textContent ?? '').replace(/\n$/, '')}\n\`\`\``);
    } else if (name === 'HR') {
      out.push('---');
    } else if (name === 'TABLE') {
      const t = tableOf(n);
      if (t) out.push(t);
    } else if (kids(n).some((c) => c.nodeType === 1 && BLOCKS.has(c.nodeName))) {
      // ブロックを包んでいるだけの <div>
      out.push(...blocksOf(n));
    } else {
      const text = line(n);
      if (text.trim()) out.push(text);
    }
  }
  flush();
  return out;
}

export function toMarkdown(root: MdNode): string {
  return blocksOf(root).join('\n\n');
}
