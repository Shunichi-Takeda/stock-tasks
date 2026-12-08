import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/**
 * 「言葉で探して、候補から選ぶ」欄。打つと自動で探す（検索ボタンは無い）。
 *
 * サーバーへの検索を増やしすぎないための決まり:
 * - 打ち終わってから delay ミリ秒待って、1 回だけ探す（打っている間は探さない）
 * - 日本語の変換中は探さない（確定してから）
 * - min 文字より短い言葉では探さない
 * - 同時に走らせるのは 1 本だけ。返事を待つ間に言葉が変わったら、返事のあとに最後の言葉で 1 回だけ探す
 * - 同じ言葉は、この欄を開いている間は 2 度探さない（結果を覚えておく）
 * delay が 0 のときは、手元の一覧から探すものとして、打つたびにすぐ探す。
 */
export function SearchPick<T>(p: {
  placeholder: string;
  search: (q: string, page: number) => Promise<T[]>;
  row: (item: T) => ComponentChildren;
  onPick: (item: T) => void;
  /** 続きを探せる検索（メッセージ）では、ボタンの文言を渡す */
  more?: string;
  /** 打ち終わってから探すまでの待ち時間（ミリ秒）。0 なら、打つたびにすぐ探す（手元の一覧から探すとき） */
  delay?: number;
  /** この文字数より短い言葉では探さない（既定は 1） */
  min?: number;
  /** サーバーを待たずにすぐ出せる候補（手元の一覧から）。サーバーの結果より上に出す */
  instant?: (q: string) => T[];
  onFocus?: () => void;
}) {
  const delay = p.delay ?? 0;
  const min = p.min ?? 1;
  const [q, setQ] = useState('');
  const [items, setItems] = useState<T[] | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const running = useRef(false);
  /** いま欄にある言葉（返事が来たときに、まだ同じ言葉かを見る） */
  const current = useRef('');
  /** 返事を待つ間に変わった言葉（返事のあとに探す） */
  const queued = useRef<string | null>(null);
  const cache = useRef(new Map<string, T[]>());
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const run = async (word: string, pg: number) => {
    const key = `${pg}\n${word}`;
    const show = (found: T[]) => {
      if (!alive.current || current.current !== word) return;
      setItems((prev) => (pg === 0 ? found : [...(prev ?? []), ...found]));
      setPage(pg);
    };
    const hit = cache.current.get(key);
    if (hit) return show(hit);
    if (running.current) {
      if (pg === 0) queued.current = word;
      return;
    }
    running.current = true;
    setBusy(true);
    setErr('');
    try {
      const found = await p.search(word, pg);
      cache.current.set(key, found);
      show(found);
    } catch (e) {
      if (alive.current && current.current === word) setErr(e instanceof Error ? e.message : String(e));
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
      const next = queued.current;
      queued.current = null;
      if (alive.current && next != null && next === current.current && next !== word) void run(next, 0);
    }
  };

  /** 言葉が変わったとき。待ち時間を置いてから探す */
  const changed = (raw: string, now = false) => {
    const word = raw.trim();
    current.current = word;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    queued.current = null;
    setErr('');
    if (word.length < min) return setItems(null);
    if (composing.current) return;
    if (delay === 0 || now || cache.current.has(`0\n${word}`)) return void run(word, 0);
    // 前の言葉の結果は消して、探している途中だと分かるようにする
    setItems(null);
    timer.current = setTimeout(() => void run(word, 0), delay);
  };

  const word = q.trim();
  const local = p.instant && word ? p.instant(word) : [];
  const waiting = delay > 0 && word.length >= min && items === null && !err;
  const pick = (it: T) => {
    p.onPick(it);
    setItems(null);
    setQ('');
    current.current = '';
    if (timer.current) clearTimeout(timer.current);
  };

  return (
    <div class="pick">
      <div class="pickbar">
        <input
          type="text" value={q} placeholder={p.placeholder}
          onFocus={p.onFocus}
          onInput={(e) => {
            setQ(e.currentTarget.value);
            changed(e.currentTarget.value);
          }}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={(e) => {
            composing.current = false;
            changed(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              // 変換の確定の Enter では探さない。待たずに探したいときの Enter
              if (!e.isComposing && !composing.current) changed(q, true);
            }
          }}
        />
      </div>
      {err && <div class="err" style={{ margin: '4px 0 0' }}>{err}</div>}
      {word && delay > 0 && word.length < min && local.length === 0 && <div class="hint">{min} 文字以上で探します。</div>}
      {(local.length > 0 || items || waiting) && (
        <div class="picklist">
          {local.map((it, i) => <button type="button" class="pickrow" key={`l${i}`} onClick={() => pick(it)}>{p.row(it)}</button>)}
          {waiting && <div class="hint" style={{ padding: '6px 8px' }}>探しています…</div>}
          {items && items.length === 0 && local.length === 0 && <div class="hint" style={{ padding: '6px 8px' }}>見つかりませんでした。</div>}
          {items?.map((it, i) => <button type="button" class="pickrow" key={i} onClick={() => pick(it)}>{p.row(it)}</button>)}
          {p.more && items && <button type="button" class="btn link" disabled={busy} onClick={() => run(word, page + 1)}>{busy ? '探しています…' : p.more}</button>}
        </div>
      )}
    </div>
  );
}
