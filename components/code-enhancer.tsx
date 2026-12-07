'use client';

import { useEffect } from 'react';
import { enhanceCodeBlocks } from '@/components/code-block/enhance';
import { copyText } from '@/lib/copy-text';

function flash(el: HTMLElement, attr = 'data-copied') {
  el.setAttribute(attr, 'true');
  setTimeout(() => el.removeAttribute(attr), 1500);
}

/**
 * Enhances rendered article HTML inside the element with the given id:
 * interactive code blocks (highlighting, line numbers, wrap, theme, collapse, fullscreen, copy)
 * and click-to-copy for inline code.
 */
export default function CodeEnhancer({ targetId }: { targetId: string }) {
  useEffect(() => {
    const root = document.getElementById(targetId);
    if (!root) return;

    const restoreBlocks = enhanceCodeBlocks(root);

    // Inline code: click to copy
    const inlineCodes = Array.from(root.querySelectorAll<HTMLElement>('code')).filter((c) => !c.closest('pre, .cb-host'));
    const handlers = inlineCodes.map((code) => {
      // Notes saved by the old editor carry Tailwind classes on <code>; replace them with the shared style
      code.className = 'inline-code';
      code.title = 'Click to copy';
      const handler = async () => {
        if (await copyText(code.textContent ?? '')) flash(code);
      };
      code.addEventListener('click', handler);
      return () => code.removeEventListener('click', handler);
    });

    return () => {
      handlers.forEach((remove) => remove());
      restoreBlocks();
    };
  }, [targetId]);

  return null;
}
