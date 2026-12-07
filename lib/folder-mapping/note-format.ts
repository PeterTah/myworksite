'use client';

// Converts a Markdown note to the HTML the rich text editor works with, and back.
// Things plain Markdown can't express (underline, highlight, alignment, sized images,
// merged table cells) are written as inline HTML, which Markdown allows, so they
// survive the round trip and still render in other Markdown apps.

import { marked } from 'marked';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import { fsApi } from './api';
import { parentRel } from './types';

const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n(\r?\n)*/;

/** Resolves a path written relative to the note into a path inside the mapped root (null for URLs). */
export function resolveRel(fileRel: string, target: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) return null;
  let clean = target.split('#')[0].split('?')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep as written
  }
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

/** Path of `targetRel` as written from inside the note's folder, e.g. "assets/shot.png" or "../img/a.png". */
function relativeTo(fileRel: string, targetRel: string): string {
  const from = parentRel(fileRel).split('/').filter(Boolean);
  const to = targetRel.split('/').filter(Boolean);
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  const rel = [...from.slice(i).map(() => '..'), ...to.slice(i)].join('/');
  return rel.split('/').map(encodeURIComponent).join('/');
}

export interface EditorDoc {
  html: string;
  /** YAML front matter kept aside and written back unchanged */
  frontMatter: string;
}

/** `rootId`/`fileRel` are given for files in mapped folders, so relative images load; omit them for Knowledge Base notes */
export function markdownToEditorHtml(markdown: string, rootId?: string, fileRel?: string): EditorDoc {
  const frontMatter = markdown.match(FRONT_MATTER)?.[0] ?? '';
  const raw = marked.parse(markdown.slice(frontMatter.length), { gfm: true, breaks: false, async: false }) as string;
  const clean = DOMPurify.sanitize(raw, { FORBID_TAGS: ['style', 'form', 'script'] });

  const tpl = document.createElement('template');
  tpl.innerHTML = clean;

  // marked ends every code block with a newline; drop it so the editor doesn't show an empty last line
  tpl.content.querySelectorAll('pre > code').forEach((code) => {
    const text = code.textContent ?? '';
    if (text.endsWith('\n')) code.textContent = text.slice(0, -1);
  });

  // Relative images load from the mapped folder
  tpl.content.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src');
    if (!rootId || fileRel === undefined || src?.startsWith('/api/')) return;
    const rel = src ? resolveRel(fileRel, src) : null;
    if (rel !== null) img.setAttribute('src', fsApi.rawUrl(rootId, rel));
  });

  // GFM task lists ("- [x] done") become the editor's checklists
  tpl.content.querySelectorAll('ul').forEach((ul) => {
    const items = [...ul.children].filter((c) => c.tagName === 'LI');
    const boxes = items.map((li) => li.querySelector(':scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox]'));
    if (!items.length || boxes.some((b) => !b)) return;
    ul.setAttribute('data-type', 'taskList');
    items.forEach((li, i) => {
      const box = boxes[i] as HTMLInputElement;
      li.setAttribute('data-type', 'taskItem');
      li.setAttribute('data-checked', box.hasAttribute('checked') ? 'true' : 'false');
      const next = box.nextSibling;
      if (next?.nodeType === Node.TEXT_NODE) next.textContent = next.textContent!.replace(/^\s+/, '');
      box.remove();
    });
  });

  return { html: tpl.innerHTML, frontMatter };
}

/* ------------------------------------------------------------------ HTML -> Markdown */

function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*',
    strongDelimiter: '**',
    bulletListMarker: '-',
    hr: '---',
    linkStyle: 'inlined',
  });

  // Text like "<vxrail-manager-ip>" would be read as an HTML tag and vanish when shown; escape it
  const escapeText = td.escape.bind(td);
  td.escape = (text: string) => escapeText(text).replace(/</g, '\\<');

  td.addRule('strike', {
    filter: ['del', 's'],
    replacement: (content) => `~~${content}~~`,
  });
  td.addRule('underline', {
    filter: ['u'],
    replacement: (content) => `<u>${content}</u>`,
  });
  td.addRule('highlight', {
    filter: ['mark'],
    replacement: (content) => `<mark>${content}</mark>`,
  });

  // Centred/right-aligned paragraphs and headings stay as HTML blocks
  td.addRule('aligned', {
    filter: (node) => /^(P|H[1-6])$/.test(node.nodeName) && !!node.style.textAlign && node.style.textAlign !== 'left' && node.parentNode?.nodeName !== 'TD' && node.parentNode?.nodeName !== 'TH',
    replacement: (_content, node) => `\n\n${(node as HTMLElement).outerHTML}\n\n`,
  });

  // Resized images keep their width
  td.addRule('sizedImage', {
    filter: (node) => node.nodeName === 'IMG' && !!node.getAttribute('width'),
    replacement: (_content, node) => {
      const img = node as HTMLImageElement;
      const alt = (img.getAttribute('alt') ?? '').replace(/"/g, '&quot;');
      return `<img src="${img.getAttribute('src') ?? ''}" alt="${alt}" width="${img.getAttribute('width')}">`;
    },
  });

  // Bullet, numbered and checklist items with compact markers ("- ", "1. ", "- [x] ")
  td.addRule('listItem', {
    filter: 'li',
    replacement: (content, node) => {
      const li = node as HTMLElement;
      const parent = li.parentNode as HTMLElement;
      let prefix = '- ';
      if (li.getAttribute('data-type') === 'taskItem') prefix = `- [${li.getAttribute('data-checked') === 'true' ? 'x' : ' '}] `;
      else if (parent.nodeName === 'OL') {
        const start = Number(parent.getAttribute('start') ?? 1) || 1;
        prefix = `${start + [...parent.children].indexOf(li)}. `;
      }
      const body = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '')
        // keep a nested list tight against the item's text
        .replace(/\n{2,}(?=(?:[-*+]|\d+\.) )/g, '\n')
        .replace(/\n/g, `\n${' '.repeat(Math.min(prefix.length, 4))}`)
        .replace(/[ \t]+$/gm, '');
      return prefix + body + (li.nextSibling ? '\n' : '');
    },
  });

  // Tables: GFM pipe tables, or HTML when cells are merged
  td.addRule('table', {
    filter: 'table',
    replacement: (_content, node) => {
      const table = node as HTMLTableElement;
      const merged = [...table.querySelectorAll('td, th')].some((c) => Number(c.getAttribute('colspan') ?? 1) > 1 || Number(c.getAttribute('rowspan') ?? 1) > 1);
      if (merged) {
        const copy = table.cloneNode(true) as HTMLTableElement;
        copy.removeAttribute('style');
        copy.querySelectorAll('colgroup').forEach((c) => c.remove());
        copy.querySelectorAll('[colspan="1"]').forEach((c) => c.removeAttribute('colspan'));
        copy.querySelectorAll('[rowspan="1"]').forEach((c) => c.removeAttribute('rowspan'));
        copy.querySelectorAll('[colwidth]').forEach((c) => c.removeAttribute('colwidth'));
        return `\n\n${copy.outerHTML}\n\n`;
      }
      const rows = [...table.querySelectorAll('tr')].map((tr) =>
        [...tr.children].map((cell) =>
          td
            .turndown((cell as HTMLElement).innerHTML)
            .trim()
            .replace(/\n+/g, '<br>')
            .replace(/\|/g, '\\|'),
        ),
      );
      if (!rows.length) return '';
      const cols = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`;
      const [head, ...body] = rows;
      return `\n\n${[line(head), `| ${Array(cols).fill('---').join(' | ')} |`, ...body.map(line)].join('\n')}\n\n`;
    },
  });

  return td;
}

let turndown: TurndownService | null = null;

export function editorHtmlToMarkdown(html: string, rootId?: string, fileRel?: string, frontMatter = ''): string {
  turndown ??= createTurndown();
  const tpl = document.createElement('template');
  tpl.innerHTML = html;

  // Images stored in the mapped folder go back to paths relative to the note
  tpl.content.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    if (!src.startsWith('/api/fs/file?')) return;
    const params = new URLSearchParams(src.slice(src.indexOf('?') + 1));
    const path = params.get('path');
    if (rootId && fileRel !== undefined && params.get('root') === rootId && path) img.setAttribute('src', relativeTo(fileRel, path));
  });
  // Checkbox widgets inside checklist items carry no text
  tpl.content.querySelectorAll('li[data-type="taskItem"] > label').forEach((l) => l.remove());

  const md = unescapeWikiLinks(turndown.turndown(tpl.innerHTML)).replace(/\n{3,}/g, '\n\n').trim();
  return `${frontMatter}${md}\n`;
}

/** Markdown escaping turns [[Note]] into \[\[Note\]\]; put links back the way they were typed */
function unescapeWikiLinks(md: string): string {
  return md.replace(/\\\[\\\[((?:[^\]\n]|\\\])+?)\\\]\\\]/g, (_m, inner: string) => `[[${inner.replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, '$1')}]]`);
}
