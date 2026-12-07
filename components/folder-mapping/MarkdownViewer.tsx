'use client';

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { fsApi } from '@/lib/folder-mapping/api';
import { parentRel } from '@/lib/folder-mapping/types';
import { enhanceCodeBlocks } from '@/components/code-block/enhance';
import { replaceWikiLinks } from '@/lib/wikilinks';

export interface MarkdownViewerHandle {
  scrollToRatio: (r: number) => void;
}

/** Resolves a link/image path written relative to the open file into a path inside the mapped root. */
function resolveRel(fileRel: string, target: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) return null; // absolute URL, protocol or in-page anchor
  const clean = decodeURIComponent(target.split('#')[0].split('?')[0]);
  const parts = clean.startsWith('/') ? [] : parentRel(fileRel).split('/').filter(Boolean);
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}

/**
 * Renders Markdown (or already-converted HTML, e.g. from DOCX) as formatted, sanitised
 * content. Relative images load from the mapped folder; relative links to other files
 * open them in the app.
 */
const MarkdownViewer = forwardRef<
  MarkdownViewerHandle,
  {
    source: string;
    isHtml?: boolean;
    rootId: string;
    fileRel: string;
    onOpenLink?: (rel: string) => void;
  }
>(function MarkdownViewer({ source, isHtml = false, rootId, fileRel, onOpenLink }, ref) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    scrollToRatio: (r) => {
      const el = scrollRef.current;
      if (el) el.scrollTop = r * (el.scrollHeight - el.clientHeight);
    },
  }));

  const html = useMemo(() => {
    // [[Wiki links]] become links resolved on click (to a note, or another file by name)
    const withLinks = isHtml
      ? source
      : replaceWikiLinks(source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''), (l) => {
          const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
          return `<a href="#" class="wikilink" data-wikilink="${esc(l.target)}">${esc(l.alias ?? l.target)}</a>`;
        });
    const raw = isHtml ? source : (marked.parse(withLinks, { gfm: true, breaks: false, async: false }) as string);
    const clean = DOMPurify.sanitize(raw, { ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'form', 'input'] });
    if (isHtml) return clean;

    const tpl = document.createElement('template');
    tpl.innerHTML = clean;
    tpl.content.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src');
      const rel = src ? resolveRel(fileRel, src) : null;
      if (rel !== null) img.setAttribute('src', fsApi.rawUrl(rootId, rel));
      img.setAttribute('loading', 'lazy');
    });
    tpl.content.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href')!;
      const rel = resolveRel(fileRel, href);
      if (rel !== null) a.setAttribute('data-local', rel);
      else if (!href.startsWith('#')) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      }
    });
    return tpl.innerHTML;
  }, [source, isHtml, rootId, fileRel]);

  // Turn fenced code blocks into interactive code blocks after each render
  useEffect(() => enhanceCodeBlocks(bodyRef.current), [html]);

  const onClick = (e: React.MouseEvent) => {
    const wiki = (e.target as HTMLElement).closest('a[data-wikilink]');
    if (wiki) {
      e.preventDefault();
      const target = wiki.getAttribute('data-wikilink')!;
      void fetch(`/api/resolve-link?target=${encodeURIComponent(target)}&from=${encodeURIComponent(`fs:${rootId}:${fileRel}`)}`)
        .then((r) => r.json())
        .then((r: { href: string; kind?: string; rootId?: string; rel?: string }) => {
          if (r.kind === 'fs' && r.rootId === rootId && r.rel) onOpenLink?.(r.rel);
          else window.location.href = r.href;
        });
      return;
    }
    const a = (e.target as HTMLElement).closest('a[data-local]');
    if (!a) return;
    e.preventDefault();
    onOpenLink?.(a.getAttribute('data-local')!);
  };

  return (
    <div ref={scrollRef} className="fm-scroll h-full overflow-auto">
      <article ref={bodyRef} onClick={onClick} className="prose fm-prose mx-auto max-w-[880px] px-10 py-8" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
});

export default MarkdownViewer;
