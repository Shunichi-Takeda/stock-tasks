import type { Task } from './types';

const STEP = 1024;

/** 列の中の並び。並び順のあるものが上（小さい順）、無いものはその下に期限の近い順。 */
export function sortColumn(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const ra = a.meta.rank;
    const rb = b.meta.rank;
    if (ra != null && rb != null) return ra - rb || a.id - b.id;
    if (ra != null) return -1;
    if (rb != null) return 1;
    return (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.id - b.id;
  });
}

/**
 * 列のいちばん上に置く並び順。完了の枠に放り込んだカードを、完了の列を開いたときに見失わないように使う。
 * 列のカードを読み込んでいなくても、これまでのどの値（0 付近の小さな数・以前に放り込んだ分）より小さく、
 * 後から放り込んだものほど上になるよう、時刻の負の値にする。
 */
export const topRank = (now = Date.now()): number => -now;

/**
 * column（動かすカードを除いた、表示順の列）の index 番目にカードを入れるときに、
 * 並び順を書き込む必要のあるタスクと値を返す。
 * 入れる位置より上に並び順の無いカードがあれば、それらにも上から順に振る
 * （振らないと「並び順のあるものが上」の規則で順番が入れ替わってしまうため）。
 */
export function planInsert(column: Task[], index: number, movedId: number): { id: number; rank: number }[] {
  const above = column.slice(0, index);
  const next = column[index];
  const writes: { id: number; rank: number }[] = [];
  let last: number | null = null;
  for (const t of above) {
    if (t.meta.rank != null) last = t.meta.rank;
    else {
      last = (last ?? 0) + STEP;
      writes.push({ id: t.id, rank: last });
    }
  }
  const nextRank = next?.meta.rank;
  let rank: number;
  if (last != null && nextRank != null) rank = (last + nextRank) / 2;
  else if (last != null) rank = last + STEP;
  else if (nextRank != null) rank = nextRank - STEP;
  else rank = 0;
  writes.push({ id: movedId, rank });
  return writes;
}
