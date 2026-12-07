'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useDirs, useFM } from '@/lib/folder-mapping/store';
import { fsApi } from '@/lib/folder-mapping/api';
import { kindOf } from '@/lib/folder-mapping/file-types';
import { nodeKey, parentRel, type MappedRoot, type SearchHit } from '@/lib/folder-mapping/types';
import FolderNode, { PANE_ROW_HEIGHT, type TreeRow } from './FolderNode';
import ContextMenu, { type MenuItem } from './ContextMenu';
import { flatten } from './FolderTree';
import { ClockIcon, FileIcon, FolderIcon, ListTreeIcon, PlusIcon, SearchIcon, StarIcon, XIcon } from './Icons';
import { BUILTIN_KB_ROOT } from '@/lib/folder-mapping/builtin';
import { copyPath, createIn, deleteItems, relabelRoot, renameItem, unmapRoot } from './actions';

/**
 * Left pane of the /folders workspace: Map Local Folder button, folder search,
 * Favorites / Recently opened, and the virtualized folder tree.
 */
export default function FolderTreePane({ onMapRequest }: { onMapRequest: (hint?: { path?: string; message?: string }) => void }) {
  const roots = useFM((s) => s.roots);
  const expanded = useFM((s) => s.expanded);
  const selectedFolder = useFM((s) => s.selectedFolder);
  const openFile = useFM((s) => s.openFile);
  const showFiles = useFM((s) => s.showFilesInTree);
  const listView = useFM((s) => s.listView);
  const { setExpanded, selectFolder, openFileRef, toggleFilesInTree, setListView, expandTo } = useFM.getState();
  const dirs = useDirs((s) => s.dirs);
  const load = useDirs((s) => s.load);

  const { rows, parents, missing } = useMemo(() => flatten(roots, expanded, dirs, showFiles), [roots, expanded, dirs, showFiles]);
  const indexOf = useMemo(() => new Map(rows.map((r, i) => [r.key, i])), [rows]);

  // Lazy loading: fetch the contents of any expanded folder that is visible but not loaded yet
  useEffect(() => {
    for (const [rootId, rel] of missing) void load(rootId, rel);
  }, [missing, load]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => PANE_ROW_HEIGHT, overscan: 12 });

  const [focusIndex, setFocusIndex] = useState(-1);
  const [animKey, setAnimKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const selectedKey = selectedFolder && listView === 'folder' ? nodeKey(selectedFolder.rootId, selectedFolder.rel) : null;
  const openKey = openFile ? nodeKey(openFile.rootId, openFile.rel) : null;

  const toggle = useCallback(
    (row: TreeRow) => {
      if (row.type !== 'root' && row.type !== 'folder') return;
      const open = !row.expanded;
      setExpanded(row.key, open);
      if (open) {
        void load(row.rootId, row.rel);
        setAnimKey(row.key);
      }
    },
    [load, setExpanded],
  );

  useEffect(() => {
    if (!animKey) return;
    const t = setTimeout(() => setAnimKey(null), 450);
    return () => clearTimeout(t);
  }, [animKey]);

  const activate = useCallback(
    (row: TreeRow, index: number) => {
      setFocusIndex(index);
      if (row.type === 'root' || row.type === 'folder') {
        selectFolder({ rootId: row.rootId, rel: row.rel });
        if (!row.expanded && row.hasChildren) toggle(row);
      } else if (row.type === 'file') {
        selectFolder({ rootId: row.rootId, rel: parentRel(row.rel) });
        openFileRef({ rootId: row.rootId, rel: row.rel, name: row.name });
      }
    },
    [openFileRef, selectFolder, toggle],
  );

  const openMenu = useCallback(
    (e: React.MouseEvent, row: TreeRow) => {
      e.preventDefault();
      if (row.type === 'status') return;
      const { rootId, rel } = row;
      const items: MenuItem[] =
        row.type === 'file'
          ? [
              { label: 'Open', onSelect: () => openFileRef({ rootId, rel, name: row.name }) },
              { label: 'Rename…', shortcut: 'F2', onSelect: () => renameItem(rootId, rel, false) },
              { label: 'Copy path', onSelect: () => copyPath(rootId, rel) },
              { separator: true, label: '' },
              { label: 'Delete…', danger: true, onSelect: () => deleteItems(rootId, [rel], [row.name]) },
            ]
          : [
              { label: 'New file…', onSelect: () => createIn(rootId, rel, false) },
              { label: 'New folder…', onSelect: () => createIn(rootId, rel, true) },
              { separator: true, label: '' },
              { label: 'Refresh', onSelect: () => useDirs.getState().load(rootId, rel, true) },
              { label: 'Copy path', onSelect: () => copyPath(rootId, rel) },
              ...(row.type === 'root' && rootId === BUILTIN_KB_ROOT
                ? []
                : row.type === 'root'
                ? [
                    { label: 'Rename label…', onSelect: () => relabelRoot(rootId) },
                    { separator: true, label: '' },
                    { label: 'Unmap folder', danger: true, onSelect: () => unmapRoot(rootId) },
                  ]
                : [
                    { label: 'Rename…', shortcut: 'F2', onSelect: () => renameItem(rootId, rel, true) },
                    { separator: true, label: '' },
                    { label: 'Delete folder…', danger: true, onSelect: () => deleteItems(rootId, [rel], [row.name]) },
                  ]),
            ];
      setMenu({ x: e.clientX, y: e.clientY, items });
    },
    [openFileRef],
  );

  // Keep keyboard focus on the selected row when the selection changes elsewhere (breadcrumbs, search)
  useEffect(() => {
    if (!selectedKey) return;
    const i = indexOf.get(selectedKey);
    if (i !== undefined) {
      setFocusIndex(i);
      virtualizer.scrollToIndex(i, { align: 'auto' });
    }
    // only when the selection itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!rows.length) return;
    const cur = rows[focusIndex];
    const move = (i: number) => {
      const next = Math.max(0, Math.min(rows.length - 1, i));
      setFocusIndex(next);
      virtualizer.scrollToIndex(next, { align: 'auto' });
    };
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        move(focusIndex + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        move(focusIndex - 1);
        break;
      case 'Home':
        e.preventDefault();
        move(0);
        break;
      case 'End':
        e.preventDefault();
        move(rows.length - 1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (cur && (cur.type === 'root' || cur.type === 'folder')) {
          if (!cur.expanded && cur.hasChildren) toggle(cur);
          else move(focusIndex + 1);
        }
        break;
      case 'ArrowLeft': {
        e.preventDefault();
        if (cur && (cur.type === 'root' || cur.type === 'folder') && cur.expanded) toggle(cur);
        else {
          const parentKey = parents[focusIndex];
          const p = parentKey ? indexOf.get(parentKey) : undefined;
          if (p !== undefined) move(p);
        }
        break;
      }
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (cur) activate(cur, focusIndex);
        break;
      case 'F2':
        if (cur && cur.type !== 'status' && cur.type !== 'root') {
          e.preventDefault();
          void renameItem(cur.rootId, cur.rel, cur.type === 'folder');
        }
        break;
      case 'ContextMenu':
        if (cur) {
          e.preventDefault();
          const el = document.getElementById(`fm-tree-${focusIndex}`)?.getBoundingClientRect();
          if (el) openMenu({ preventDefault() {}, clientX: el.left + 40, clientY: el.bottom } as React.MouseEvent, cur);
        }
        break;
    }
  };

  /* ------------------------------------------------------------ search */

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const t = setTimeout(() => {
      setSearching(true);
      fsApi
        .search(q)
        .then((r) => setHits(r.hits))
        .catch(() => setHits([]))
        .finally(() => setSearching(false));
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  const clearSearch = () => {
    setQuery('');
    setHits(null);
  };

  const openHit = (h: SearchHit) => {
    if (h.isDir) {
      expandTo({ rootId: h.rootId, rel: h.rel }, true);
      selectFolder({ rootId: h.rootId, rel: h.rel });
    } else {
      expandTo({ rootId: h.rootId, rel: h.rel });
      selectFolder({ rootId: h.rootId, rel: parentRel(h.rel) });
      openFileRef({ rootId: h.rootId, rel: h.rel, name: h.name });
    }
    clearSearch();
  };

  /* ------------------------------------------------------------ drag & drop mapping */

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const text = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).trim().split('\n')[0];
    if (text && /^([a-zA-Z]:[\\/]|\\\\|\/|file:)/.test(text)) {
      onMapRequest({ path: decodeURI(text.replace(/^file:\/\/\/([a-zA-Z]:)/, '$1').replace(/^file:\/\//, '')) });
      return;
    }
    const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
    if (entry) {
      onMapRequest({
        message: entry.isDirectory
          ? `Browsers don't share the full location of a dropped folder. Click "Browse for a folder…" and choose "${entry.name}", or paste its path below.`
          : 'Drop a folder rather than a file, or paste a folder path below.',
      });
    }
  };

  /* ------------------------------------------------------------ render */

  const items = virtualizer.getVirtualItems();
  const firstAnimIndex = animKey ? (indexOf.get(animKey) ?? -1) : -1;
  const isUnderAnim = (i: number) => {
    if (!animKey) return false;
    for (let p = parents[i]; p; ) {
      if (p === animKey) return true;
      const pi = indexOf.get(p);
      p = pi !== undefined ? parents[pi] : null;
    }
    return false;
  };

  return (
    <div
      className={`flex h-full flex-col bg-[var(--fm-sidebar)] ${dragOver ? 'fm-drop-target' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.some((t) => t === 'Files' || t === 'text/plain' || t === 'text/uri-list')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="space-y-2 border-b border-[var(--fm-border)] p-2.5">
        <button onClick={() => onMapRequest()} className="fm-btn-primary flex w-full items-center justify-center gap-1.5">
          <PlusIcon width={15} height={15} /> Map Local Folder
        </button>
        <div className="relative">
          <SearchIcon width={14} height={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--fm-muted)]" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setHits(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') clearSearch();
              if (e.key === 'Enter' && hits?.[0]) openHit(hits[0]);
            }}
            placeholder="Search folders and files"
            aria-label="Search folders and files"
            className="fm-input w-full py-1.5 pl-8 pr-7 text-[12.5px]"
          />
          {query && (
            <button onClick={clearSearch} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--fm-muted)] hover:text-[var(--fm-text)]">
              <XIcon width={13} height={13} />
            </button>
          )}
        </div>
      </div>

      {query.trim() && hits !== null ? (
        <PaneSearchResults hits={hits} searching={searching} onOpen={openHit} roots={roots} />
      ) : (
        <>
          <div className="border-b border-[var(--fm-border)] px-1.5 py-1.5">
            {([
              ['favorites', 'Favorites', <StarIcon key="s" width={15} height={15} className="text-amber-400" />],
              ['recent', 'Recently opened', <ClockIcon key="c" width={15} height={15} className="text-[var(--fm-accent)]" />],
            ] as const).map(([view, label, icon]) => (
              <button
                key={view}
                onClick={() => setListView(view)}
                className={`fm-tree-row flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-[13px] ${listView === view ? 'fm-selected' : ''}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
            <span>Mapped folders</span>
            <button
              onClick={toggleFilesInTree}
              title={showFiles ? 'Hide files in tree' : 'Show files in tree'}
              aria-pressed={showFiles}
              className={`fm-icon-btn h-6 w-6 ${showFiles ? 'text-[var(--fm-accent)]' : ''}`}
            >
              <ListTreeIcon width={14} height={14} />
            </button>
          </div>

          {roots.length === 0 ? (
            <div className="m-3 rounded-lg border border-dashed border-[var(--fm-border-strong)] p-4 text-center text-[12.5px] text-[var(--fm-muted)]">
              <FolderIcon width={28} height={28} className="mx-auto mb-2 opacity-60" />
              No folders mapped yet.
              <br />
              Click <b>Map Local Folder</b> or drop a folder path here.
            </div>
          ) : (
            <div
              ref={scrollRef}
              role="tree"
              aria-label="Mapped folders"
              tabIndex={0}
              aria-activedescendant={focusIndex >= 0 ? `fm-tree-${focusIndex}` : undefined}
              onKeyDown={onKeyDown}
              onFocus={() => focusIndex < 0 && rows.length && setFocusIndex(Math.max(0, selectedKey ? (indexOf.get(selectedKey) ?? 0) : 0))}
              className="fm-scroll relative min-h-0 flex-1 overflow-auto pb-4 outline-none"
            >
              <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {items.map((v) => {
                  const row = rows[v.index];
                  const anim = isUnderAnim(v.index) ? v.index - firstAnimIndex : null;
                  return (
                    <FolderNode
                      key={row.key}
                      variant="pane"
                      index={v.index}
                      row={row}
                      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: PANE_ROW_HEIGHT, transform: `translateY(${v.start}px)` }}
                      selected={row.key === selectedKey || (row.type === 'file' && row.key === openKey)}
                      focused={v.index === focusIndex}
                      animate={anim}
                      onToggle={toggle}
                      onActivate={activate}
                      onContextMenu={openMenu}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

function PaneSearchResults({ hits, searching, onOpen, roots }: { hits: SearchHit[]; searching: boolean; onOpen: (h: SearchHit) => void; roots: MappedRoot[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: hits.length, getScrollElement: () => ref.current, estimateSize: () => 40, overscan: 8 });
  const rootName = (id: string) => roots.find((r) => r.id === id)?.name ?? '';

  return (
    <div ref={ref} className="fm-scroll min-h-0 flex-1 overflow-auto p-1.5">
      <div className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
        {searching ? 'Searching…' : `${hits.length}${hits.length === 200 ? '+' : ''} result${hits.length === 1 ? '' : 's'}`}
      </div>
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((it) => {
          const h = hits[it.index];
          const where = [rootName(h.rootId), ...parentRel(h.rel).split('/').filter(Boolean)].join(' › ');
          return (
            <button
              key={`${h.rootId}:${h.rel}`}
              onClick={() => onOpen(h)}
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 40, transform: `translateY(${it.start}px)` }}
              className="fm-tree-row flex items-center gap-2 rounded-md px-2.5 text-left"
            >
              {h.isDir ? <FolderIcon className="fm-folder-icon shrink-0" /> : <FileIcon kind={kindOf(h.name)} />}
              <span className="min-w-0">
                <span className="block truncate text-[13px]">{h.name}</span>
                <span className="block truncate text-[11px] text-[var(--fm-muted)]">{where}</span>
              </span>
            </button>
          );
        })}
      </div>
      {!searching && hits.length === 0 && <p className="px-2.5 py-2 text-[12.5px] text-[var(--fm-muted)]">No folders or files match.</p>}
    </div>
  );
}
