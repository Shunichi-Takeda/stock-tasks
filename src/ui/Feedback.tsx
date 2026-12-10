import { useEffect, useRef, useState } from 'preact/hooks';
import { extensionVersion } from '../alive';
import { ISSUES_URL, feedbackUrl, type FeedbackContext } from '../feedback';

/** ヘッダーの「要望・不具合 ▾」。GitHub の Issue フォームを、版・画面などを入れて新しいタブで開く */
export function FeedbackMenu(p: { context: () => Omit<FeedbackContext, 'version' | 'userAgent'> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: Event) => {
      if (ref.current && !e.composedPath().includes(ref.current)) setOpen(false);
    };
    window.addEventListener('mousedown', h, true);
    return () => window.removeEventListener('mousedown', h, true);
  }, [open]);
  const ctx = (): FeedbackContext => ({ ...p.context(), version: extensionVersion() || '不明', userAgent: navigator.userAgent });
  const go = (url: string) => {
    window.open(url, '_blank', 'noopener');
    setOpen(false);
  };
  return (
    <div class="fb" ref={ref}>
      <button class="btn" onClick={() => setOpen(!open)} title="GitHub の Issue で、要望・不具合を受けています">要望・不具合 ▾</button>
      {open && (
        <div class="pop right">
          <div class="item" onClick={() => go(feedbackUrl('bug', ctx()))}>🐞 不具合を報告する</div>
          <div class="item" onClick={() => go(feedbackUrl('feature', ctx()))}>💡 改修を要望する</div>
          <div class="sep" />
          <div class="item" onClick={() => go(ISSUES_URL)}>出ている要望・不具合を見る</div>
          <div class="note">
            GitHub の画面で開きます（誰でも読める場所です。顧客名・タスクの中身・人の名前は書かないでください）。
            アカウントが無い人は、Stock の「96_Stockタスク拡張」のコックピットのノートのメッセージへ。
          </div>
        </div>
      )}
    </div>
  );
}
