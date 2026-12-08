/**
 * 人ごとの色。Stock のユーザー id から決めるので、名前を変えても・誰の画面でも同じ色になる。
 * 色相を黄金角ずつずらし、id が近い人どうしでも離れた色にする。白い文字が読める濃さにそろえる。
 */
export function memberColor(id: number): string {
  const hue = Math.round((Math.abs(id) * 137.508) % 360);
  // 黄〜黄緑は明るく見えるので、少し暗くする
  const light = hue >= 45 && hue <= 170 ? 34 : 44;
  return `hsl(${hue} 58% ${light}%)`;
}
