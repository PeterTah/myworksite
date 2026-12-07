'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useDirs, useFM, type FileRef } from '@/lib/folder-mapping/store';
import { kindOf } from '@/lib/folder-mapping/file-types';
import { nodeKey, parentRel } from '@/lib/folder-mapping/types';
import Breadcrumbs from './Breadcrumbs';
import ContextMenu, { type MenuItem } from './ContextMenu';
import { ClockIcon, FileIcon, FolderIcon, PlusIcon, RefreshIcon, SearchIcon, SortIcon, StarIcon, XIcon } from './Icons';
import { copyPath, createIn, deleteItems, renameItem } from './actions';

interface Item {
  key: string;
  rootId: string;
  rel: string;
  name: string;
  isDir: boolean;
  mtime?: number;
  size?: number;
  /** Secondary line: location (favorites) or when it was opened (recent) */
  sub?: string;
}

const ROW = 34;

function formatDate(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString(undefined, { year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric', month: 'short', day: 'numeric' });
}

function timeAgo(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return formatDate(ms);
}

export default function FileList() {
  const roots = useFM((s) => s.roots);
  const selectedFolder = useFM((s) => s.selectedFolder);
  const openFile = useFM((s) => s.openFile);
  const listView = useFM((s) => s.listView);
  const sortDir = useFM((s) => s.sortDir);
  const favorites = useFM((s) => s.favorites);
  const recent = useFM((s) => s.recent);
  const { setSort, selectFolder, openFileRef, toggleFavorite, expandTo } = useFM.getState();

  const dirKey = selectedFolder ? nodeKey(selectedFolder.rootId, selectedFolder.rel) : null;
  const dir = useDirs((s) => (dirKey ? s.dirs[dirKey] : undefined));
  const load = useDirs((s) => s.load);

  useEffect(() => {
    if (selectedFolder && listView === 'folder') void load(selectedFolder.rootId, selectedFolder.rel);
  }, [selectedFolder, listView, load]);

  const [filter, setFilter] = useState('');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<number>(-1);
  const [focus, setFocus] = useState(-1);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  // Reset filter and selection when the folder/view changes
  useEffect(() => {
    setFilter('');
    setSelection(new Set());
    setFocus(-1);
  }, [dirKey, listView]);

  const rootName = useCallback((id: string) => roots.find((r) => r.id === id)?.name ?? '?', [roots]);
  const favKeys = useMemo(() => new Set(favorites.map((f) => nodeKey(f.rootId, f.rel))), [favorites]);

  const items: Item[] = useMemo(() => {
    let list: Item[] = [];
    if (listView === 'favorites') {
      list = favorites.map((f) => ({ key: nodeKey(f.rootId, f.rel), ...f, isDir: false, sub: [rootName(f.rootId), ...parentRel(f.rel).split('/').filter(Boolean)].join(' › ') }));
    } else if (listView === 'recent') {
      list = recent.map((f) => ({ key: nodeKey(f.rootId, f.rel), ...f, isDir: false, mtime: f.at, sub: `${rootName(f.rootId)} · opened ${timeAgo(f.at)}` }));
    } else if (dir?.data && selectedFolder) {
      const { rootId } = selectedFolder;
      list = [
        ...dir.data.folders.map((f) => ({ key: nodeKey(rootId, f.rel), rootId, rel: f.rel, name: f.name, isDir: true })),
        ...dir.data.files.map((f) => ({ key: nodeKey(rootId, f.rel), rootId, rel: f.rel, name: f.name, isDir: false, mtime: f.mtime, size: f.size })),
      ];
    }

    const q = filter.trim().toLowerCase();
    if (q) list = list.filter((i) => i.name.toLowerCase().includes(q));

    if (listView !== 'recent') {
      const mul = sortDir === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1; // folders stay on top, like Explorer
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) * mul;
      });
    }
    return list;
  }, [listView, favorites, recent, dir, selectedFolder, filter, sortDir, rootName]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW, overscan: 10 });

  const openItem = useCallback(
    (it: Item) => {
      if (it.isDir) {
        expandTo({ rootId: it.rootId, rel: it.rel });
        selectFolder({ rootId: it.rootId, rel: it.rel });
      } else {
        openFileRef({ rootId: it.rootId, rel: it.rel, name: it.name });
      }
    },
    [expandTo, openFileRef, selectFolder],
  );

  const clickItem = (e: React.MouseEvent, it: Item, index: number) => {
    setFocus(index);
    if (e.shiftKey && anchor >= 0) {
      const [a, b] = [Math.min(anchor, index), Math.max(anchor, index)];
      setSelection(new Set(items.slice(a, b + 1).map((i) => i.key)));
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      setSelection((s) => {
        const next = new Set(s);
        if (next.has(it.key)) next.delete(it.key);
        else next.add(it.key);
        return next;
      });
      setAnchor(index);
      return;
    }
    setSelection(new Set([it.key]));
    setAnchor(index);
    if (!it.isDir) openItem(it);
  };

  const selectedItems = () => items.filter((i) => selection.has(i.key));

  const openMenu = (e: React.MouseEvent, it: Item | null, index = -1) => {
    e.preventDefault();
    e.stopPropagation();
    let chosen = it ? (selection.has(it.key) ? selectedItems() : [it]) : [];
    if (it && !selection.has(it.key)) {
      setSelection(new Set([it.key]));
      setAnchor(index);
    }
    chosen = chosen.filter((c) => c.rootId === chosen[0]?.rootId); // bulk operations work within one mapped folder
    const files = chosen.filter((c) => !c.isDir);
    const one = chosen.length === 1 ? chosen[0] : null;
    const canCreate = listView === 'folder' && selectedFolder;
    const allFav = files.length > 0 && files.every((f) => favKeys.has(f.key));

    const menuItems: MenuItem[] = [
      ...(one ? [{ label: one.isDir ? 'Open folder' : 'Open', shortcut: 'Enter', onSelect: () => openItem(one) }] : []),
      ...(files.length
        ? [{ label: allFav ? 'Remove from favorites' : 'Add to favorites', onSelect: () => files.forEach((f) => (allFav || !favKeys.has(f.key)) && toggleFavorite(toRef(f))) }]
        : []),
      ...(one && listView !== 'folder' ? [{ label: 'Show in folder', onSelect: () => revealItem(one) }] : []),
      ...(one ? [{ label: 'Copy path', onSelect: () => copyPath(one.rootId, one.rel) }] : []),
      ...(canCreate
        ? [
            { separator: true, label: '' },
            { label: 'New file…', onSelect: () => createIn(selectedFolder.rootId, selectedFolder.rel, false) },
            { label: 'New folder…', onSelect: () => createIn(selectedFolder.rootId, selectedFolder.rel, true) },
            { label: 'Refresh', onSelect: () => load(selectedFolder.rootId, selectedFolder.rel, true) },
          ]
        : []),
      ...(chosen.length
        ? [
            { separator: true, label: '' },
            ...(one ? [{ label: 'Rename…', shortcut: 'F2', onSelect: () => renameItem(one.rootId, one.rel, one.isDir) }] : []),
            {
              label: chosen.length > 1 ? `Delete ${chosen.length} items…` : 'Delete…',
              shortcut: 'Del',
              danger: true,
              onSelect: () => deleteItems(chosen[0].rootId, chosen.map((c) => c.rel), chosen.map((c) => c.name)),
            },
          ]
        : []),
    ];
    if (menuItems.length) setMenu({ x: e.clientX, y: e.clientY, items: menuItems });
  };

  const revealItem = (it: Item) => {
    const folder = { rootId: it.rootId, rel: parentRel(it.rel) };
    expandTo(folder, true);
    selectFolder(folder);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!items.length) return;
    const go = (i: number, extend: boolean) => {
      const n = Math.max(0, Math.min(items.length - 1, i));
      setFocus(n);
      virtualizer.scrollToIndex(n, { align: 'auto' });
      if (extend && anchor >= 0) {
        const [a, b] = [Math.min(anchor, n), Math.max(anchor, n)];
        setSelection(new Set(items.slice(a, b + 1).map((x) => x.key)));
      } else {
        setSelection(new Set([items[n].key]));
        setAnchor(n);
      }
    };
    const cur = items[focus];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      go(focus + 1, e.shiftKey);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      go(focus - 1, e.shiftKey);
    } else if (e.key === 'Home') {
      e.preventDefault();
      go(0, e.shiftKey);
    } else if (e.key === 'End') {
      e.preventDefault();
      go(items.length - 1, e.shiftKey);
    } else if (e.key === 'Enter' && cur) {
      e.preventDefault();
      openItem(cur);
    } else if (e.key === 'Backspace' && listView === 'folder' && selectedFolder?.rel) {
      e.preventDefault();
      selectFolder({ rootId: selectedFolder.rootId, rel: parentRel(selectedFolder.rel) });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelection(new Set(items.map((i) => i.key)));
    } else if (e.key === 'F2' && cur) {
      e.preventDefault();
      void renameItem(cur.rootId, cur.rel, cur.isDir);
    } else if (e.key === 'Delete' && selection.size) {
      e.preventDefault();
      const chosen = selectedItems();
      if (!chosen.length) return;
      const rootId = chosen[0].rootId;
      const same = chosen.filter((c) => c.rootId === rootId);
      void deleteItems(rootId, same.map((c) => c.rel), same.map((c) => c.name));
    } else if (e.key === 'Escape') {
      setSelection(new Set());
    }
  };

  /* ------------------------------------------------------------ header */

  const title =
    listView === 'favorites' ? (
      <span className="flex items-center gap-2 text-[13px] font-semibold"><StarIcon width={15} height={15} className="text-amber-400" filled /> Favorites</span>
    ) : listView === 'recent' ? (
      <span className="flex items-center gap-2 text-[13px] font-semibold"><ClockIcon width={15} height={15} className="text-[var(--fm-accent)]" /> Recently opened</span>
    ) : selectedFolder ? (
      <Breadcrumbs rootId={selectedFolder.rootId} rel={selectedFolder.rel} />
    ) : (
      <span className="text-[13px] text-[var(--fm-muted)]">No folder selected</span>
    );

  const fileCount = items.filter((i) => !i.isDir).length;
  const emptyText =
    listView === 'favorites'
      ? 'No favorites yet. Right-click a file or click its star to add it.'
      : listView === 'recent'
        ? 'Files you open will appear here.'
        : !selectedFolder
          ? 'Select a folder in the tree to see its files.'
          : dir?.error
            ? dir.error
            : dir?.loading && !dir.data
              ? 'Loading…'
              : filter
                ? 'No files match your search.'
                : 'This folder is empty.';

  return (
    <div className="flex h-full flex-col bg-[var(--fm-list)]" onContextMenu={(e) => openMenu(e, null)}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--fm-border)] px-3">
        <div className="min-w-0 flex-1">{title}</div>
        {listView === 'folder' && selectedFolder && (
          <>
            <button onClick={() => createIn(selectedFolder.rootId, selectedFolder.rel, false)} className="fm-icon-btn" title="New file">
              <PlusIcon width={15} height={15} />
            </button>
            <button onClick={() => load(selectedFolder.rootId, selectedFolder.rel, true)} className="fm-icon-btn" title="Refresh">
              <RefreshIcon width={14} height={14} className={dir?.loading ? 'animate-spin' : ''} />
            </button>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--fm-border)] px-3 py-2">
        <div className="relative flex-1">
          <SearchIcon width={13} height={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--fm-muted)]" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFilter('');
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                scrollRef.current?.focus();
                setFocus(0);
              }
            }}
            placeholder={listView === 'folder' ? 'Search files' : `Search ${listView}`}
            aria-label="Search files"
            className="fm-input w-full py-1 pl-7 pr-6 text-[12.5px]"
          />
          {filter && (
            <button onClick={() => setFilter('')} aria-label="Clear" className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--fm-muted)] hover:text-[var(--fm-text)]">
              <XIcon width={12} height={12} />
            </button>
          )}
        </div>
      </div>

      {listView !== 'recent' && (
        <div className="flex shrink-0 items-center border-b border-[var(--fm-border)] px-3 text-[11px] font-medium uppercase tracking-wide text-[var(--fm-muted)]">
          <button onClick={() => setSort('name')} className="fm-sort flex flex-1 items-center gap-1 py-1.5 text-left text-[var(--fm-text)]">
            Name <SortIcon dir={sortDir} />
          </button>
          <span className="w-7" />
        </div>
      )}

      <div
        ref={scrollRef}
        tabIndex={0}
        role="listbox"
        aria-multiselectable="true"
        aria-label="Files"
        aria-activedescendant={focus >= 0 ? `fm-file-${focus}` : undefined}
        onKeyDown={onKeyDown}
        onClick={(e) => e.target === e.currentTarget && setSelection(new Set())}
        className="fm-scroll relative min-h-0 flex-1 overflow-auto py-1 outline-none"
      >
        {items.length === 0 ? (
          <p className={`px-4 py-6 text-center text-[12.5px] ${dir?.error && listView === 'folder' ? 'text-[var(--fm-danger)]' : 'text-[var(--fm-muted)]'}`}>{emptyText}</p>
        ) : (
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((v) => {
              const it = items[v.index];
              const isOpen = !it.isDir && openFile?.rootId === it.rootId && openFile.rel === it.rel;
              const isSel = selection.has(it.key);
              const fav = favKeys.has(it.key);
              return (
                <div
                  key={it.key}
                  id={`fm-file-${v.index}`}
                  role="option"
                  aria-selected={isSel}
                  onClick={(e) => clickItem(e, it, v.index)}
                  onDoubleClick={() => openItem(it)}
                  onContextMenu={(e) => openMenu(e, it, v.index)}
                  title={it.sub ? `${it.name}\n${it.sub}` : it.name}
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: ROW, transform: `translateY(${v.start}px)` }}
                  className="px-1.5"
                >
                  <div
                    className={`fm-tree-row group flex h-full cursor-pointer select-none items-center gap-2.5 rounded-md px-2 text-[13px] ${isSel ? 'fm-multi' : ''} ${
                      isOpen ? 'fm-selected' : ''
                    } ${v.index === focus ? 'fm-focused' : ''}`}
                  >
                    {it.isDir ? <FolderIcon className="fm-folder-icon shrink-0" /> : <FileIcon kind={kindOf(it.name)} />}
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate ${it.isDir ? 'text-[var(--fm-muted)]' : ''}`}>{it.name}</span>
                      {it.sub && listView !== 'folder' && <span className="-mt-0.5 block truncate text-[10.5px] text-[var(--fm-muted)]">{it.sub}</span>}
                    </span>
                    {!it.isDir ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(toRef(it));
                        }}
                        aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded transition-opacity hover:bg-[var(--fm-hover-strong)] ${
                          fav ? 'text-amber-400' : 'text-[var(--fm-muted)] opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <StarIcon width={13} height={13} filled={fav} />
                      </button>
                    ) : (
                      <span className="w-6 shrink-0" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--fm-border)] px-3 text-[11px] text-[var(--fm-muted)]">
        <span>
          {fileCount} file{fileCount === 1 ? '' : 's'}
          {items.length - fileCount > 0 && ` · ${items.length - fileCount} folder${items.length - fileCount === 1 ? '' : 's'}`}
        </span>
        {selection.size > 1 && <span>{selection.size} selected</span>}
      </div>

      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

function toRef(it: Item): FileRef {
  return { rootId: it.rootId, rel: it.rel, name: it.name };
}
