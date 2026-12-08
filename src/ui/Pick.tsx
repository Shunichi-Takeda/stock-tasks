import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/**
 * 「言葉で探して、候補から選ぶ」欄。search は page（0 始まり）を受け取り、続きがある検索では「さらに探す」を出す。
 */
export function SearchPick<T>(p: {
  placeholder: string;
  search: (q: string, page: number) => Promise<T[]>;
  row: (item: T) => ComponentChildren;
  onPick: (item: T) => void;
  /** 続きを探せる検索（メッセージ）では、ボタンの文言を渡す */
  more?: string;
  /** 入力のたびに探す（手元の一覧から探すとき） */
  live?: boolean;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<T[] | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (word: string, pg: number) => {
    if (!word.trim()) return setItems(null);
    setBusy(true);
    setErr('');
    try {
      const found = await p.search(word, pg);
      setItems(pg === 0 ? found : [...(items ?? []), ...found]);
      setPage(pg);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="pick">
      <div class="pickbar">
        <input
          type="text" value={q} placeholder={p.placeholder}
          onInput={(e) => {
            setQ(e.currentTarget.value);
            if (p.live) void run(e.currentTarget.value, 0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void run(q, 0);
            }
          }}
        />
        {!p.live && <button type="button" class="btn" disabled={busy || !q.trim()} onClick={() => run(q, 0)}>{busy ? '検索中…' : '検索'}</button>}
      </div>
      {err && <div class="err" style={{ margin: '4px 0 0' }}>{err}</div>}
      {items && (
        <div class="picklist">
          {items.length === 0 && <div class="hint" style={{ padding: '6px 8px' }}>見つかりませんでした。</div>}
          {items.map((it, i) => (
            <button
              type="button" class="pickrow" key={i}
              onClick={() => {
                p.onPick(it);
                setItems(null);
                setQ('');
              }}
            >{p.row(it)}</button>
          ))}
          {p.more && <button type="button" class="btn link" disabled={busy} onClick={() => run(q, page + 1)}>{busy ? '検索中…' : p.more}</button>}
        </div>
      )}
    </div>
  );
}
