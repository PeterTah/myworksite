import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { addHeadingIds } from './headings';
import { replaceWikiLinks } from './wikilinks';
import { allDocs, buildResolver, ensureIndex } from './search/engine';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'input', 'label', 'del', 'details', 'summary', 'h1', 'h2'],
  allowedAttributes: {
    '*': ['class', 'id', 'title', 'style', 'data-*'],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    input: ['type', 'checked', 'disabled'],
    ol: ['start', 'type'],
    td: ['colspan', 'rowspan', 'colwidth'],
    th: ['colspan', 'rowspan', 'colwidth', 'scope'],
    code: ['class'],
  },
  allowedStyles: {
    '*': {
      'text-align': [/^(left|right|center|justify)$/],
      width: [/^\d+(\.\d+)?(px|%|em|rem)$/],
      'min-width': [/^\d+(\.\d+)?(px|%|em|rem)$/],
    },
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  transformTags: {
    // Checkboxes in rendered notes are display-only
    input: (tagName, attribs) => ({ tagName, attribs: { ...attribs, disabled: 'disabled' } }),
  },
};

export function sanitize(html: string): string {
  return sanitizeHtml(html, SANITIZE);
}

/** Turns [[links]] into anchors: to notes, to files in mapped folders, or "create this note" */
export function linkWikiLinks(content: string): string {
  if (!content.includes('[[')) return content;
  const resolve = buildResolver(allDocs());
  return replaceWikiLinks(content, (l) => {
    const text = esc(l.alias ?? l.target);
    const target = resolve(l.target);
    if (target) return `<a href="${esc(target.href)}" class="wikilink${target.kind === 'fs' ? ' wikilink-file' : ''}">${text}</a>`;
    const href = `/notes/new?title=${encodeURIComponent(l.target)}`;
    return `<a href="${esc(href)}" class="wikilink wikilink-missing" title="No note called “${esc(l.target)}” yet. Click to create it.">${text}</a>`;
  });
}

/** Note content (Markdown or HTML) to safe HTML for display */
export async function renderNoteHtml(note: { content: string; contentType: string }, headingPrefix = ''): Promise<string> {
  await ensureIndex({ includeFs: false });
  const isHtml = note.contentType === 'html';
  const linked = linkWikiLinks(note.content);
  const raw = isHtml ? linked : await marked(linked, { gfm: true });
  return addHeadingIds(sanitize(raw), headingPrefix);
}
