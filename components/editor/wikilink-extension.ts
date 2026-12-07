'use client';

import { Extension } from '@tiptap/core';
import Suggestion, { type SuggestionProps, type SuggestionKeyDownProps } from '@tiptap/suggestion';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { WIKILINK_RE } from '@/lib/wikilinks';

/**
 * [[Wiki links]] in the rich text editor:
 *  - typing [[ suggests note titles (Enter/Tab inserts, Esc closes);
 *  - links are highlighted while editing;
 *  - Ctrl/Cmd+click on a link opens the note (or offers to create it).
 */

interface Target {
  title: string;
  hint?: string;
  create?: boolean;
}

let targets: Promise<Target[]> | null = null;
let loadedAt = 0;

function loadTargets(): Promise<Target[]> {
  if (!targets || Date.now() - loadedAt > 30_000) {
    loadedAt = Date.now();
    targets = fetch('/api/palette')
      .then((r) => r.json())
      .then((d: { notes: { title: string; category: string; subcategory?: string }[] }) =>
        d.notes.map((n) => ({ title: n.title, hint: n.subcategory ? `${n.category} / ${n.subcategory}` : n.category })),
      )
      .catch(() => []);
  }
  return targets;
}

function rank(title: string, q: string): number {
  const t = title.toLowerCase();
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 50;
  const i = t.indexOf(q);
  if (i >= 0) return 30 - Math.min(i, 20);
  // all words present
  return q.split(/\s+/).every((w) => t.includes(w)) ? 10 : 0;
}

async function suggest(query: string): Promise<Target[]> {
  if (query.includes(']') || query.length > 120) return [];
  const q = query.trim().toLowerCase();
  const list = (await loadTargets())
    .map((t) => ({ t, s: rank(t.title, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 8)
    .map((x) => x.t);
  if (q && !list.some((t) => t.title.toLowerCase() === q)) list.push({ title: query.trim(), hint: 'New note (link now, create later)', create: true });
  return list;
}

/** Small dropdown rendered next to the cursor */
function popupRenderer() {
  let el: HTMLDivElement | null = null;
  let items: Target[] = [];
  let index = 0;
  let pick: (t: Target) => void = () => {};

  const draw = () => {
    if (!el) return;
    el.innerHTML = '';
    if (!items.length) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `wikilink-option${i === index ? ' is-active' : ''}`;
      const title = document.createElement('span');
      title.className = 'wikilink-option-title';
      title.textContent = it.create ? `+ ${it.title}` : it.title;
      b.appendChild(title);
      if (it.hint) {
        const hint = document.createElement('span');
        hint.className = 'wikilink-option-hint';
        hint.textContent = it.hint;
        b.appendChild(hint);
      }
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pick(it);
      });
      el!.appendChild(b);
    });
  };

  const place = (props: SuggestionProps<Target>) => {
    const rect = props.clientRect?.();
    if (!el || !rect) return;
    el.style.left = `${Math.min(rect.left, window.innerWidth - 340)}px`;
    el.style.top = `${rect.bottom + 6}px`;
  };

  return {
    onStart: (props: SuggestionProps<Target>) => {
      el = document.createElement('div');
      el.className = 'wikilink-popup';
      el.setAttribute('role', 'listbox');
      document.body.appendChild(el);
      items = props.items;
      index = 0;
      pick = (t) => props.command(t);
      place(props);
      draw();
    },
    onUpdate: (props: SuggestionProps<Target>) => {
      items = props.items;
      index = Math.min(index, Math.max(0, items.length - 1));
      pick = (t) => props.command(t);
      place(props);
      draw();
    },
    onKeyDown: ({ event }: SuggestionKeyDownProps) => {
      if (!items.length) return false;
      if (event.key === 'ArrowDown') index = (index + 1) % items.length;
      else if (event.key === 'ArrowUp') index = (index - 1 + items.length) % items.length;
      else if (event.key === 'Enter' || event.key === 'Tab') {
        pick(items[index]);
        return true;
      } else if (event.key === 'Escape') {
        items = [];
        draw();
        return true;
      } else return false;
      draw();
      return true;
    },
    onExit: () => {
      el?.remove();
      el = null;
    },
  };
}

function decorate(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text?.includes('[[')) return;
    for (const m of node.text.matchAll(WIKILINK_RE)) {
      decos.push(Decoration.inline(pos + m.index!, pos + m.index! + m[0].length, { class: 'wikilink-text', title: 'Ctrl+click to open' }));
    }
  });
  return DecorationSet.create(doc, decos);
}

async function openLink(target: string) {
  const r = await fetch(`/api/resolve-link?target=${encodeURIComponent(target)}`).then((x) => x.json()).catch(() => null);
  if (r?.href) window.open(r.href, '_blank', 'noopener');
}

export const WikiLink = Extension.create({
  name: 'wikiLink',

  addProseMirrorPlugins() {
    const decoKey = new PluginKey('wikiLinkDecorations');
    return [
      Suggestion<Target>({
        editor: this.editor,
        pluginKey: new PluginKey('wikiLinkSuggest'),
        char: '[[',
        allowSpaces: true,
        allowedPrefixes: null,
        // Only the last unclosed "[[" before the cursor counts (titles contain spaces, and
        // the same paragraph may already hold finished links)
        findSuggestionMatch: ({ $position }) => {
          const before = $position.parent.textBetween(0, $position.parentOffset, undefined, '￼');
          const i = before.lastIndexOf('[[');
          if (i < 0) return null;
          const query = before.slice(i + 2);
          if (query.includes(']') || query.includes('￼') || query.length > 100) return null;
          return { range: { from: $position.start() + i, to: $position.pos }, query, text: before.slice(i) };
        },
        items: ({ query }) => suggest(query),
        command: ({ editor, range, props }) => {
          // Swallow a "]]" the user may already have typed
          const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size), '');
          const to = after === ']]' ? range.to + 2 : range.to;
          editor.chain().focus().insertContentAt({ from: range.from, to }, `[[${props.title}]]`).run();
        },
        render: popupRenderer,
      }),
      new Plugin({
        key: decoKey,
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old),
        },
        props: {
          decorations: (state) => decoKey.getState(state),
          handleClick: (view, pos, event) => {
            if (!(event.ctrlKey || event.metaKey)) return false;
            const $pos = view.state.doc.resolve(pos);
            const node = $pos.parent.maybeChild($pos.index());
            const text = node?.isText ? node.text ?? '' : '';
            const offset = pos - ($pos.pos - $pos.textOffset);
            for (const m of text.matchAll(WIKILINK_RE)) {
              if (offset >= m.index! && offset <= m.index! + m[0].length) {
                void openLink(m[1]);
                return true;
              }
            }
            return false;
          },
        },
      }),
    ];
  },
});
