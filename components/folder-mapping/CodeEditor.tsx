'use client';

import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import hljs from './hljs';

const HIGHLIGHT_LIMIT = 300_000; // characters; larger files are edited as plain text to stay responsive

export interface CodeEditorHandle {
  scrollRatio: () => number;
  textarea: () => HTMLTextAreaElement | null;
}

/**
 * Plain <textarea> laid exactly over a syntax-highlighted <pre>. The textarea keeps
 * native editing, undo, IME and spell-check behaviour; the <pre> only paints colours.
 */
const CodeEditor = forwardRef<
  CodeEditorHandle,
  {
    value: string;
    onChange: (v: string) => void;
    language?: string;
    wrap?: boolean;
    lineNumbers?: boolean;
    onScrollRatio?: (r: number) => void;
    readOnly?: boolean;
  }
>(function CodeEditor({ value, onChange, language, wrap = false, lineNumbers = true, onScrollRatio, readOnly }, ref) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    scrollRatio: () => {
      const t = taRef.current;
      return t ? t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight) : 0;
    },
    textarea: () => taRef.current,
  }));

  const html = useMemo(() => {
    if (!language || value.length > HIGHLIGHT_LIMIT || !hljs.getLanguage(language)) return null;
    try {
      return hljs.highlight(value, { language, ignoreIllegals: true }).value;
    } catch {
      return null;
    }
  }, [value, language]);

  const lines = useMemo(() => (lineNumbers && !wrap ? value.split('\n').length : 0), [value, lineNumbers, wrap]);

  const syncScroll = () => {
    const t = taRef.current;
    if (!t) return;
    if (preRef.current) preRef.current.style.transform = `translate(${-t.scrollLeft}px, ${-t.scrollTop}px)`;
    if (gutterRef.current) gutterRef.current.style.transform = `translateY(${-t.scrollTop}px)`;
    onScrollRatio?.(t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    // Tab indents instead of leaving the editor (Esc then Tab still moves focus)
    e.preventDefault();
    const t = e.currentTarget;
    const { selectionStart: s, selectionEnd: en } = t;
    if (e.shiftKey) {
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const strip = value.slice(lineStart, lineStart + 2).match(/^ {1,2}|^\t/)?.[0].length ?? 0;
      if (!strip) return;
      onChange(value.slice(0, lineStart) + value.slice(lineStart + strip));
      requestAnimationFrame(() => t.setSelectionRange(Math.max(lineStart, s - strip), Math.max(lineStart, en - strip)));
    } else {
      // execCommand keeps the browser's undo stack intact
      if (!document.execCommand('insertText', false, '  ')) {
        onChange(value.slice(0, s) + '  ' + value.slice(en));
        requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
      }
    }
  };

  const wrapCls = wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre';

  return (
    <div className="fm-code-editor relative flex h-full min-h-0 overflow-hidden">
      {lines > 0 && (
        <div className="fm-gutter relative shrink-0 overflow-hidden select-none" aria-hidden>
          <div ref={gutterRef} className="fm-code-metrics text-right">
            {Array.from({ length: lines }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        </div>
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        {html !== null && (
          <pre ref={preRef} aria-hidden className={`fm-code-metrics hljs pointer-events-none absolute left-0 top-0 m-0 min-w-full ${wrapCls}`} style={{ width: wrap ? '100%' : undefined }}>
            <code dangerouslySetInnerHTML={{ __html: html + '\n' }} />
          </pre>
        )}
        <textarea
          ref={taRef}
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={onKeyDown}
          spellCheck={!language || language === 'markdown'}
          autoCapitalize="off"
          autoCorrect="off"
          wrap={wrap ? 'soft' : 'off'}
          className={`fm-code-metrics absolute inset-0 h-full w-full resize-none border-0 bg-transparent outline-none ${wrapCls} ${
            html !== null ? 'fm-ta-overlay' : 'text-[var(--fm-text)]'
          }`}
        />
      </div>
    </div>
  );
});

export default CodeEditor;
