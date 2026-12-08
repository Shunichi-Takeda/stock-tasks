/**
 * 開いたままの画面で、他の人の変更を取り込む間隔。
 * 操作が無いまま時間が経つほど間隔を延ばし、しばらく操作が無ければ止める
 * （別モニターに出したまま放っておかれても、Stock に読み込みを送り続けない）。
 */
export const POLL = {
  /** 操作しているあいだの間隔 */
  active: 60_000,
  /** この時間、操作が無ければ間隔を延ばす */
  idleAfter: 5 * 60_000,
  /** 延ばした後の間隔 */
  idle: 5 * 60_000,
  /** この時間、操作が無ければ止める（操作かタブへの復帰で再開する） */
  stopAfter: 30 * 60_000,
} as const;

/** 最後の操作からの時間に応じた間隔。null は止める */
export function pollInterval(idleMs: number): number | null {
  if (idleMs >= POLL.stopAfter) return null;
  return idleMs >= POLL.idleAfter ? POLL.idle : POLL.active;
}

/** いま読み込むべきか（最後の操作・最後の読み込みの時刻から決める） */
export function shouldPoll(now: number, lastActivity: number, loadedAt: number): boolean {
  const every = pollInterval(now - lastActivity);
  return every !== null && now - loadedAt >= every;
}
