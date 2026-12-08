import { render } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Markdown } from './Markdown';
import { toMarkdown, type MdNode } from './mdSerialize';

/**
 * 備考を、マークダウンの見た目のまま編集する欄。
 * 打った内容はその都度 Markdown の文字に戻して渡す。欄から出たとき（blur）に見た目を作り直すので、
 * 「- 」「# 」などの書き方で打った行も、そこで箇条書き・見出しになる。
 */
export function MarkdownEditor(p: { value: string; onChange: (v: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  /** この欄から最後に渡した文字。外から別の値が来たときだけ、見た目を作り直す */
  const emitted = useRef<string | null>(null);

  const paint = (text: string) => {
    if (!el.current) return;
    // 編集で崩れた DOM の上に重ねて描かないよう、別の場所で組み立ててから入れ替える
    const tmp = document.createElement('div');
    render(<Markdown text={text} />, tmp);
    const md = tmp.firstElementChild;
    el.current.replaceChildren(...(md ? Array.from(md.childNodes) : []));
    // チェックボックスは、この欄では押せるようにする
    el.current.querySelectorAll('input[type=checkbox]').forEach((x) => x.removeAttribute('disabled'));
  };
  const emit = () => {
    if (!el.current) return;
    const v = toMarkdown(el.current as unknown as MdNode);
    emitted.current = v;
    p.onChange(v);
  };

  useEffect(() => {
    if (p.value !== emitted.current) {
      paint(p.value);
      emitted.current = p.value;
    }
  }, [p.value]);

  return (
    <div
      ref={el}
      class="wide mdbox md editable"
      contentEditable
      onInput={emit}
      onChange={emit}
      onBlur={() => paint(emitted.current ?? p.value)}
      onPaste={(e) => {
        // 貼り付けは文字だけにする（よその書式や HTML を入れない）
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '');
      }}
    />
  );
}
