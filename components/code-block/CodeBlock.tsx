'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import hljs from '@/components/folder-mapping/hljs';
import { canonicalLanguage, languageLabel } from '@/lib/code-languages';
import { splitHighlightedLines } from '@/lib/highlight-lines';
import { useCodePrefs } from '@/lib/code-block-prefs';
import { blockClass, CodeBlockBar, CollapsedBar, gutterWidth, useFullscreen } from './chrome';

function highlight(code: string, lang: string): { html: string; detected: string } {
  try {
    if (lang === 'plaintext') return { html: hljs.highlight(code, { language: 'plaintext' }).value, detected: '' };
    if (lang && hljs.getLanguage(lang)) return { html: hljs.highlight(code, { language: lang, ignoreIllegals: true }).value, detected: '' };
    // Guessing is unreliable for short snippets and log output: only colour it when fairly sure
    const auto = hljs.highlightAuto(code);
    if (auto.language && auto.relevance >= 8) return { html: auto.value, detected: auto.language };
    return { html: hljs.highlight(code, { language: 'plaintext' }).value, detected: '' };
  } catch {
    const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return { html: esc, detected: '' };
  }
}

/** A read-only code block: highlighted, with line numbers, wrap, theme, collapse, fullscreen and copy */
export default function CodeBlock({ code, language }: { code: string; language?: string }) {
  const prefs = useCodePrefs();
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, toggleFullscreen] = useFullscreen();

  const text = code.replace(/\n$/, '');
  const lang = canonicalLanguage(language);
  const { lines, detected } = useMemo(() => {
    const h = highlight(text, lang);
    return { lines: splitHighlightedLines(h.html), detected: h.detected };
  }, [text, lang]);

  const label = lang ? languageLabel(lang) : detected ? `${languageLabel(detected)} (auto)` : 'Plain text';

  return (
    <div className={blockClass(prefs, collapsed, fullscreen)} style={{ '--cb-gutter': gutterWidth(lines.length) } as CSSProperties}>
      <CodeBlockBar
        language={<span>{label}</span>}
        lineCount={lines.length}
        getText={() => text}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        fullscreen={fullscreen}
        onToggleFullscreen={toggleFullscreen}
      />
      {collapsed && !fullscreen ? (
        <CollapsedBar lineCount={lines.length} onExpand={() => setCollapsed(false)} />
      ) : (
        <pre className="cb-pre">
          <code className="cb-code hljs">
            {lines.map((html, i) => (
              <span key={i} className="cb-line" dangerouslySetInnerHTML={{ __html: html }} />
            ))}
          </code>
        </pre>
      )}
    </div>
  );
}
