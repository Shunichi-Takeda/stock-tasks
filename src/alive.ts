/**
 * 拡張がまだ生きているか。
 * 拡張を更新・読み込み直すと、開いていたページに残った古いスクリプトからは chrome.* が使えなくなる
 * （呼ぶと「Extension context invalidated」で落ちる）。ページを読み込み直すまで、その古いスクリプトが動き続ける。
 */
export function alive(): boolean {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

// 拡張の版。古い版になった後は chrome.* が使えないので、読み込んだときに 1 回だけ読んでおく
let version = '';
try {
  version = chrome.runtime?.getManifest?.().version ?? '';
} catch {
  /* 読めなければ空のまま */
}
export const extensionVersion = (): string => version;
