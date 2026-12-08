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

export const RELOAD_MESSAGE = 'Stock Tasks が更新されました。ページを読み込み直してください。';
