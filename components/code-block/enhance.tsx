'use client';

import { createRoot, type Root } from 'react-dom/client';
import CodeBlock from './CodeBlock';

/**
 * Replaces every <pre><code> inside `root` with an interactive CodeBlock.
 * Returns a cleanup that puts the original <pre> elements back (so running it twice,
 * as React does in development, still ends with working blocks).
 */
export function enhanceCodeBlocks(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const mounted: { host: HTMLElement; pre: HTMLPreElement; react: Root }[] = [];

  root.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
    if (pre.closest('.cb, .cb-host')) return;
    const code = pre.querySelector('code');
    const text = (code ?? pre).textContent ?? '';
    const langClass = code ? [...code.classList].find((c) => c.startsWith('language-')) : undefined;
    const language = langClass?.slice('language-'.length) ?? code?.getAttribute('data-language') ?? '';

    const host = document.createElement('div');
    host.className = 'cb-host not-prose';
    pre.replaceWith(host);
    const react = createRoot(host);
    react.render(<CodeBlock code={text} language={language} />);
    mounted.push({ host, pre, react });
  });

  return () => {
    for (const m of mounted) {
      if (m.host.isConnected) m.host.replaceWith(m.pre);
      // Unmount after the current render finishes
      setTimeout(() => m.react.unmount(), 0);
    }
  };
}
