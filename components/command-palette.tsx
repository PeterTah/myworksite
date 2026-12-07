'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { openDailyNoteAction } from '@/app/actions';
import { Highlighted } from '@/components/note-extras';

/**
 * Keyboard-first navigation:
 *   Ctrl/Cmd+K        command palette (commands, notes and full-text results)
 *   Ctrl/Cmd+P        quick switcher (notes and local files; type ">" for commands)
 *   Alt+N  new note · Alt+D  today's daily note · Alt+S  seen this before? · ?  shortcuts
 */

interface PaletteData {
  notes: { slug: string; title: string; category: string; subcategory?: string; status?: string }[];
  templates: { id: string; name: string; description?: string }[];
  views: { id: string; name: string }[];
}

interface Item {
  id: string;
  section: 'Commands' | 'Recent' | 'Notes' | 'Found in text' | 'Local files' | 'Templates' | 'Views';
  label: string;
  hint?: string;
  snippet?: { text: string; ranges: [number, number][] };
  keys?: string;
  run: () => void | Promise<void>;
}

interface FullTextHit {
  id: string;
  kind: 'kb' | 'fs';
  title: string;
  href: string;
  category?: string;
  rootName?: string;
  rel?: string;
  snippet: { text: string; ranges: [number, number][] };
}

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
};

function score(text: string, q: string): number {
  if (!q) return 1;
  const t = text.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 60;
  const i = t.indexOf(q);
  if (i >= 0) return 40 - Math.min(i, 30);
  // Every word of the query appears
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 20;
  // Letters in order (fuzzy): "vsnpart" → "vSAN partition"
  let j = 0;
  for (const c of t) if (c === q[j]) j++;
  return j === q.length ? 5 : 0;
}

function readRecent(): { slug: string; title: string }[] {
  try {
    return JSON.parse(localStorage.getItem('kb-recent') ?? '[]');
  } catch {
    return [];
  }
}

function readRecentFiles(): { rootId: string; rel: string; name: string }[] {
  try {
    return JSON.parse(localStorage.getItem('folder-mapping-ui') ?? '{}').state?.recent ?? [];
  } catch {
    return [];
  }
}

const folderHref = (rootId: string, rel: string) => `/folders?root=${encodeURIComponent(rootId)}&path=${encodeURIComponent(rel)}`;

export default function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'all' | 'goto'>('all');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [data, setData] = useState<PaletteData | null>(null);
  const [fullText, setFullText] = useState<FullTextHit[]>([]);
  const [fileHits, setFileHits] = useState<{ rootId: string; rel: string; name: string }[]>([]);
  const [help, setHelp] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const show = useCallback((m: 'all' | 'goto', initial = '') => {
    setMode(m);
    setQuery(initial);
    setActive(0);
    setOpen(true);
    fetch('/api/palette')
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setFullText([]);
    setFileHits([]);
  }, []);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  const daily = useCallback(async () => {
    close();
    const { slug, created } = await openDailyNoteAction();
    router.push(created ? `/notes/${slug}/edit` : `/kb/${slug}`);
  }, [close, router]);

  // Global shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && !e.shiftKey && k === 'k') {
        e.preventDefault();
        if (open) close();
        else show('all');
      } else if (mod && k === 'p') {
        e.preventDefault();
        show(e.shiftKey ? 'all' : 'goto', e.shiftKey ? '>' : '');
      } else if (e.altKey && !mod && k === 'n') {
        e.preventDefault();
        router.push('/notes/new');
      } else if (e.altKey && !mod && k === 'd') {
        e.preventDefault();
        void daily();
      } else if (e.altKey && !mod && k === 's') {
        e.preventDefault();
        router.push('/similar');
      } else if (e.key === '?' && !mod && !e.altKey && !isTyping(e.target)) {
        e.preventDefault();
        setHelp(true);
      }
    };
    const onOpen = (e: Event) => show((e as CustomEvent).detail === 'goto' ? 'goto' : 'all');
    window.addEventListener('keydown', onKey);
    window.addEventListener('kb-open-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('kb-open-palette', onOpen);
    };
  }, [open, close, show, router, daily]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const commandsOnly = query.startsWith('>');
  const q = (commandsOnly ? query.slice(1) : query).trim().toLowerCase();

  // Full-text and file-name search as you type
  useEffect(() => {
    if (!open || commandsOnly || q.length < 2) {
      Promise.resolve().then(() => {
        setFullText([]);
        setFileHits([]);
      });
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}&limit=10`)
        .then((r) => r.json())
        .then((d) => live && setFullText(d.results ?? []))
        .catch(() => {});
      fetch(`/api/fs/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : { hits: [] }))
        // Notes are already listed above; skip their files in the built-in Knowledge Base folder
        .then((d) => live && setFileHits((d.hits ?? []).filter((h: { isDir: boolean; rootId: string }) => !h.isDir && h.rootId !== 'kb').slice(0, 8)))
        .catch(() => {});
    }, 140);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, open, commandsOnly]);

  const noteSlug = pathname.startsWith('/kb/') ? pathname.split('/')[2] : null;
  const currentNote = data?.notes.find((n) => n.slug === noteSlug);

  const commands = useMemo<Item[]>(() => {
    const c: Omit<Item, 'section'>[] = [
      { id: 'new', label: 'New note', keys: 'Alt+N', run: () => go('/notes/new') },
      { id: 'new-sr', label: 'New SR case note', run: () => go('/notes/new?template=sr-case-notes&category=Service%20Request') },
      { id: 'daily', label: "Open today's daily note", keys: 'Alt+D', run: daily },
      { id: 'similar', label: 'Seen this before? (paste an error)', keys: 'Alt+S', run: () => go('/similar') },
      { id: 'meeting', label: 'Record a meeting (transcript, summary, action items)', run: () => go('/meetings/new') },
      { id: 'views', label: 'Views: filter notes and cases', run: () => go('/views') },
      { id: 'open-cases', label: 'Open cases', run: () => go('/views?status=open%2Cwaiting&sort=updated&view=open-cases') },
      { id: 'tags', label: 'Browse tags', run: () => go('/tags') },
      { id: 'graph', label: 'Graph of linked notes', run: () => go('/graph') },
      { id: 'folders', label: 'Local folders workspace', run: () => go('/folders') },
      { id: 'templates', label: 'Manage templates', run: () => go('/templates') },
      { id: 'trash', label: 'Trash (restore deleted items)', run: () => go('/trash') },
      { id: 'migrate', label: 'Convert HTML notes to Markdown', run: () => go('/migrate') },
      { id: 'home', label: 'Go home', run: () => go('/') },
      {
        id: 'theme',
        label: 'Toggle dark mode',
        run: () => {
          close();
          window.dispatchEvent(new Event('kb-toggle-theme'));
        },
      },
      {
        id: 'backup',
        label: 'Download a backup',
        run: () => {
          close();
          window.location.assign('/api/backup');
        },
      },
      {
        id: 'banner',
        label: 'Edit the banner',
        run: () => {
          close();
          window.scrollTo({ top: 0 });
          window.dispatchEvent(new Event('kb-edit-banner'));
        },
      },
      {
        id: 'import',
        label: 'Import a Markdown file',
        run: () => {
          close();
          window.dispatchEvent(new Event('kb-import'));
        },
      },
      {
        id: 'restore',
        label: 'Restore from a backup',
        run: () => {
          close();
          window.dispatchEvent(new Event('kb-restore'));
        },
      },
      {
        id: 'help',
        label: 'Keyboard shortcuts',
        keys: '?',
        run: () => {
          close();
          setHelp(true);
        },
      },
    ];
    if (noteSlug) {
      const title = currentNote?.title ?? 'this note';
      c.unshift(
        { id: 'edit', label: `Edit “${title}”`, run: () => go(`/notes/${noteSlug}/edit`) },
        { id: 'history', label: `History of “${title}”`, run: () => go(`/kb/${noteSlug}/history`) },
        { id: 'promote', label: `Promote “${title}” to a runbook`, run: () => go(`/notes/new?promote=${noteSlug}`) },
        {
          id: 'link-to',
          label: `New note linking to “${title}”`,
          run: () => go(`/notes/new?title=${encodeURIComponent(`Re: ${title}`)}`),
        },
      );
    }
    return c.map((x) => ({ ...x, section: 'Commands' as const }));
  }, [go, daily, close, noteSlug, currentNote]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const rank = <T,>(list: T[], label: (x: T) => string, n: number) =>
      list
        .map((x) => ({ x, s: score(label(x), q) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, n)
        .map((r) => r.x);

    const wantCommands = commandsOnly || mode === 'all';
    if (wantCommands) out.push(...rank(commands, (c) => c.label, commandsOnly ? 30 : q ? 6 : 8));
    if (commandsOnly) return out;

    if (!q) {
      const recent = readRecent().slice(0, 8);
      out.push(...recent.map((n): Item => ({ id: `recent-${n.slug}`, section: 'Recent', label: n.title, hint: 'Note', run: () => go(`/kb/${n.slug}`) })));
      out.push(
        ...readRecentFiles()
          .slice(0, 5)
          .map((f): Item => ({ id: `recent-fs-${f.rootId}-${f.rel}`, section: 'Recent', label: f.name, hint: 'Local file', run: () => go(folderHref(f.rootId, f.rel)) })),
      );
      return out;
    }

    const notes = data ? rank(data.notes, (n) => n.title, 8) : [];
    out.push(
      ...notes.map((n): Item => ({
        id: `note-${n.slug}`,
        section: 'Notes',
        label: n.title,
        hint: [n.category, n.subcategory].filter(Boolean).join(' / '),
        run: () => go(`/kb/${n.slug}`),
      })),
    );
    if (!notes.some((n) => n.title.toLowerCase() === q)) {
      out.push({
        id: 'create',
        section: 'Notes',
        label: `Create note “${(commandsOnly ? query.slice(1) : query).trim()}”`,
        run: () => go(`/notes/new?title=${encodeURIComponent((commandsOnly ? query.slice(1) : query).trim())}`),
      });
    }
    const shown = new Set(notes.map((n) => `kb:${n.slug}`));
    out.push(
      ...fullText
        .filter((h) => !shown.has(h.id))
        .slice(0, 8)
        .map((h): Item => ({
          id: `ft-${h.id}`,
          section: 'Found in text',
          label: h.title,
          hint: h.kind === 'fs' ? `${h.rootName} / ${h.rel}` : h.category,
          snippet: h.snippet,
          run: () => go(h.href),
        })),
    );
    const ftFiles = new Set(fullText.filter((h) => h.kind === 'fs').map((h) => `fs:${h.rootName}:${h.rel}`));
    out.push(
      ...fileHits
        .filter((f) => !ftFiles.has(`fs:${f.rootId}:${f.rel}`))
        .map((f): Item => ({ id: `file-${f.rootId}-${f.rel}`, section: 'Local files', label: f.name, hint: f.rel, run: () => go(folderHref(f.rootId, f.rel)) })),
    );
    if (mode === 'all' && data) {
      out.push(
        ...rank(data.templates, (t) => t.name, 3).map((t): Item => ({ id: `tpl-${t.id}`, section: 'Templates', label: `New from template: ${t.name}`, run: () => go(`/notes/new?template=${t.id}`) })),
        ...rank(data.views, (v) => v.name, 3).map((v): Item => ({ id: `view-${v.id}`, section: 'Views', label: v.name, run: () => go(`/views?view=${v.id}`) })),
      );
    }
    return out;
  }, [commands, commandsOnly, mode, q, query, data, fullText, fileHits, go]);

  const safeActive = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeActive}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [safeActive]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((safeActive + 1) % Math.max(1, items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((safeActive - 1 + items.length) % Math.max(1, items.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void items[safeActive]?.run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div role="dialog" aria-modal="true" aria-label={mode === 'goto' ? 'Quick switcher' : 'Command palette'} className="w-full max-w-2xl overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder={mode === 'goto' ? 'Go to a note or file…   (type > for commands)' : 'Type a command, a note title or words inside a note…'}
              className="w-full border-b border-gray-200 bg-transparent px-4 py-3.5 text-base outline-none dark:border-gray-700"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={items[safeActive] ? `palette-${safeActive}` : undefined}
            />
            <div ref={listRef} id="palette-list" role="listbox" className="max-h-[60vh] overflow-y-auto py-1">
              {items.length === 0 && <p className="px-4 py-6 text-center text-sm text-gray-500">{q ? 'No matches' : 'Start typing'}</p>}
              {items.map((it, i) => (
                <div key={it.id}>
                  {(i === 0 || items[i - 1].section !== it.section) && (
                    <div className="px-4 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{it.section}</div>
                  )}
                  <button
                    id={`palette-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === safeActive}
                    type="button"
                    onMouseMove={() => i !== safeActive && setActive(i)}
                    onClick={() => void it.run()}
                    className={`flex w-full items-start gap-3 px-4 py-2 text-left text-sm ${i === safeActive ? 'bg-blue-50 dark:bg-blue-950/60' : ''}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{it.label}</span>
                      {it.snippet && (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-gray-500 dark:text-gray-400">
                          <Highlighted {...it.snippet} />
                        </span>
                      )}
                    </span>
                    {it.hint && <span className="max-w-[40%] shrink-0 truncate text-xs text-gray-400">{it.hint}</span>}
                    {it.keys && <kbd className="shrink-0 rounded border border-gray-300 px-1.5 text-[11px] text-gray-500 dark:border-gray-600">{it.keys}</kbd>}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-200 px-4 py-2 text-[11px] text-gray-500 dark:border-gray-700">
              <span>↑↓ choose</span>
              <span>Enter open</span>
              <span>Esc close</span>
              <span>&gt; commands</span>
              <span>? all shortcuts</span>
            </div>
          </div>
        </div>
      )}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl/⌘ + K', 'Command palette: commands, notes, full-text search'],
  ['Ctrl/⌘ + P', 'Quick switcher: jump to a note or local file'],
  ['Ctrl/⌘ + Shift + P', 'Commands only'],
  ['Alt + N', 'New note'],
  ['Alt + D', "Today's daily note"],
  ['Alt + S', 'Seen this before? (paste an error)'],
  ['?', 'This list'],
  ['Ctrl/⌘ + S', 'Save (note editor and local files)'],
  ['[[', 'Link to another note while writing'],
  ['Ctrl/⌘ + click a [[link]]', 'Open the linked note from the editor'],
  ['Ctrl/⌘ + B / I / U', 'Bold / italic / underline'],
  ['Ctrl/⌘ + E', 'Inline code'],
  ['Ctrl/⌘ + Shift + 7 / 8 / 9', 'Numbered / bullet / checklist'],
  ['Ctrl/⌘ + Alt + C', 'Code block'],
  ['Ctrl/⌘ + Z / Shift + Z', 'Undo / redo'],
];

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} className="rounded px-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Close">
            ×
          </button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="whitespace-nowrap rounded border border-gray-300 bg-gray-50 px-1.5 py-0.5 text-xs dark:border-gray-600 dark:bg-gray-800">{k}</kbd>
              </dt>
              <dd className="text-gray-600 dark:text-gray-300">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
