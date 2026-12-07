'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { NEXT_THEME, setCodePrefs, useCodePrefs, type CodePrefs } from '@/lib/code-block-prefs';
import { copyText } from '@/lib/copy-text';

const ICONS = {
  lines: 'M10 6h10M10 12h10M10 18h10M4 5h1v2M4 11h2l-2 2h2M4 17h2v2H4',
  wrap: 'M3 6h18M3 12h15a3 3 0 0 1 0 6h-4M16 16l-2 2 2 2M3 18h7',
  auto: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  light: 'M12 4V2M12 22v-2M4.9 4.9 3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1l-1.4 1.4M20.5 3.5l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  dark: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  collapse: 'M6 15l6-6 6 6',
  expand: 'M6 9l6 6 6-6',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  exitFull: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M5 12l5 5 9-11',
};

function Icon({ d }: { d: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Btn({ title, pressed, onClick, children }: { title: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="cb-btn"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      // Keep the editor's cursor where it is
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const THEME_TITLE = { auto: 'Theme: follows the app (click for light)', light: 'Theme: light (click for dark)', dark: 'Theme: dark (click to follow the app)' };

/** Fullscreen state: Esc closes it and the page behind doesn't scroll */
export function useFullscreen(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOn(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [on]);
  return [on, () => setOn((v) => !v)];
}

/** Class names for the block from the shared preferences and its own state */
export function blockClass(prefs: CodePrefs, collapsed: boolean, fullscreen: boolean): string {
  return [
    'cb',
    `cb-${prefs.theme}`,
    prefs.lineNumbers && 'cb-numbered',
    prefs.wrap && 'cb-wrap',
    collapsed && !fullscreen && 'cb-collapsed',
    fullscreen && 'cb-fullscreen',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The bar across the top of a code block: language (label or picker) on the left,
 * view toggles and copy on the right.
 */
export function CodeBlockBar({
  language,
  lineCount,
  getText,
  collapsed,
  onToggleCollapse,
  fullscreen,
  onToggleFullscreen,
}: {
  language: ReactNode;
  lineCount: number;
  getText: () => string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
}) {
  const prefs = useCodePrefs();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (await copyText(getText())) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="cb-head" contentEditable={false}>
      <div className="cb-lang">{language}</div>
      <span className="cb-count">
        {lineCount} line{lineCount === 1 ? '' : 's'}
      </span>
      <Btn title={prefs.lineNumbers ? 'Hide line numbers' : 'Show line numbers'} pressed={prefs.lineNumbers} onClick={() => setCodePrefs({ lineNumbers: !prefs.lineNumbers })}>
        <Icon d={ICONS.lines} />
      </Btn>
      <Btn title={prefs.wrap ? 'Turn off word wrap' : 'Turn on word wrap'} pressed={prefs.wrap} onClick={() => setCodePrefs({ wrap: !prefs.wrap })}>
        <Icon d={ICONS.wrap} />
      </Btn>
      <Btn title={THEME_TITLE[prefs.theme]} onClick={() => setCodePrefs({ theme: NEXT_THEME[prefs.theme] })}>
        <Icon d={ICONS[prefs.theme]} />
      </Btn>
      {!fullscreen && (
        <Btn title={collapsed ? 'Expand' : 'Collapse'} pressed={collapsed} onClick={onToggleCollapse}>
          <Icon d={collapsed ? ICONS.expand : ICONS.collapse} />
        </Btn>
      )}
      <Btn title={fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'} pressed={fullscreen} onClick={onToggleFullscreen}>
        <Icon d={fullscreen ? ICONS.exitFull : ICONS.full} />
      </Btn>
      <button type="button" className="cb-btn cb-copy" data-copied={copied || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => void copy()} title="Copy code">
        <Icon d={copied ? ICONS.check : ICONS.copy} />
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

/** Shown in place of the code while the block is collapsed */
export function CollapsedBar({ lineCount, onExpand }: { lineCount: number; onExpand: () => void }) {
  return (
    <button type="button" className="cb-collapsed-bar" contentEditable={false} onMouseDown={(e) => e.preventDefault()} onClick={onExpand}>
      {lineCount} line{lineCount === 1 ? '' : 's'} hidden · click to expand
    </button>
  );
}

/** Width of the line-number gutter, in characters */
export const gutterWidth = (lineCount: number) => `${Math.max(2, String(lineCount).length)}ch`;
