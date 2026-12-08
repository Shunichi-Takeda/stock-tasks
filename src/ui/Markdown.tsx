import type { ComponentChildren, VNode } from 'preact';

/**
 * 備考の表示用の小さな Markdown。HTML は一切通さず、要素を自分で組み立てる（備考は他の人も書けるので）。
 * 対応: 見出し（#）、箇条書き（- * + と 1.）、チェックボックス（- [ ] / - [x]）、引用（>）、コード（``` と `）、
 * 太字（**）、斜体（*）、打ち消し（~~）、リンク（[文字](URL) と素の URL）、区切り線（---）。
 */
const safeUrl = (u: string) => (/^(https?:\/\/|\/|mailto:)/i.test(u) ? u : null);

const INLINE = /(`[^`\n]+`)|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>）」]+)/g;

export function inline(text: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<code>{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong>{inline(m[2])}</strong>);
    else if (m[3]) out.push(<del>{inline(m[3])}</del>);
    else if (m[4]) out.push(<em>{inline(m[4])}</em>);
    else if (m[5]) {
      const url = safeUrl(m[6]);
      out.push(url ? <a href={url} target="_blank" rel="noreferrer">{m[5]}</a> : m[0]);
    } else if (m[7]) out.push(<a href={m[7]} target="_blank" rel="noreferrer">{m[7]}</a>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * 改行をそろえる。取り込みや API 経由で、改行が「\\n」という文字のまま入っている備考がある
 * （本物の改行が無いか、文字の「\\n」が2つ以上あるとき）ので、表示のときだけ改行として扱う。
 */
export function normalize(text: string): string {
  const t = text.replace(/\r\n?/g, '\n');
  const literal = (t.match(/\\n/g) ?? []).length;
  return literal > 0 && (!t.includes('\n') || literal >= 2) ? t.replace(/\\r?\\n|\\n/g, '\n') : t;
}

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const SEP = /^\s*\|(\s*:?-{1,}:?\s*\|)+\s*$/;
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

export function Markdown({ text }: { text: string }) {
  const lines = normalize(text).split('\n');
  const blocks: VNode[] = [];
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const kids: ComponentChildren[] = [];
    para.forEach((l, i) => {
      if (i) kids.push(<br />);
      kids.push(...inline(l));
    });
    blocks.push(<p>{kids}</p>);
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      blocks.push(<pre><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      const Tag = `h${Math.min(h[1].length + 2, 6)}` as 'h3';
      blocks.push(<Tag>{inline(h[2])}</Tag>);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push(<hr />);
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const q: string[] = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ''));
      i--;
      blocks.push(<blockquote><Markdown text={q.join('\n')} /></blockquote>);
      continue;
    }
    // 表: 「| a | b |」の行の次が「|---|---|」の行
    if (isRow(line) && i + 1 < lines.length && SEP.test(lines[i + 1])) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && isRow(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      blocks.push(
        <table>
          <thead><tr>{head.map((c) => <th>{inline(c)}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr>{head.map((_, k) => <td>{inline(r[k] ?? '')}</td>)}</tr>)}</tbody>
        </table>,
      );
      continue;
    }
    if (ITEM.test(line)) {
      flush();
      const ordered = /^\s*\d/.test(line);
      const items: VNode[] = [];
      for (; i < lines.length && ITEM.test(lines[i]); i++) {
        const m = lines[i].match(ITEM)!;
        const depth = Math.floor(m[1].replace(/\t/g, '  ').length / 2);
        const box = m[3].match(/^\[([ xX])\]\s+(.*)$/);
        items.push(
          <li style={depth ? { marginLeft: `${depth * 18}px` } : undefined} class={box ? 'check' : undefined}>
            {box && <input type="checkbox" checked={box[1] !== ' '} disabled />}
            {inline(box ? box[2] : m[3])}
          </li>,
        );
      }
      i--;
      blocks.push(ordered ? <ol>{items}</ol> : <ul>{items}</ul>);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    para.push(line);
  }
  flush();
  return <div class="md">{blocks}</div>;
}
