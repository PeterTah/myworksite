'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useDirs, useFM, type DirState } from '@/lib/folder-mapping/store';
import { kindOf } from '@/lib/folder-mapping/file-types';
import { nodeKey, parentRel, type MappedRoot, type SearchHit } from '@/lib/folder-mapping/types';
import FolderNode, { ROW_HEIGHT, type TreeRow } from './FolderNode';
import ContextMenu, { type MenuItem } from './ContextMenu';
import { FileIcon, FolderIcon } from './Icons';
import { BUILTIN_KB_ROOT } from '@/lib/folder-mapping/builtin';
import { copyPath, createIn, deleteItems, relabelRoot, renameItem, unmapRoot } from './actions';

/** Turns the mapped roots + expanded state + loaded folders into the flat list of visible rows. */
export function flatten(roots: MappedRoot[], expanded: Record<string, true>, dirs: Record<string, DirState>, showFiles: boolean) {
  const rows: TreeRow[] = [];
  const parents: (string | null)[] = []; // key of each row's parent, for keyboard nav and the expand animation
  const missing: [string, string][] = [];

  const walk = (rootId: string, rel: string, depth: number, parentKey: string) => {
    const state = dirs[nodeKey(rootId, rel)];
    if (!state?.data) {
      if (state?.error) rows.push({ type: 'status', key: `${parentKey}#err`, text: state.error, depth, error: true });
      else {
        missing.push([rootId, rel]);
        rows.push({ type: 'status', key: `${parentKey}#loading`, text: 'Loading…', depth });
      }
      parents.push(parentKey);
      return;
    }
    const { folders, files } = state.data;
    for (const f of folders) {
      const key = nodeKey(rootId, f.rel);
      const isOpen = !!expanded[key];
      const childState = dirs[key];
      rows.push({
        type: 'folder', key, rootId, rel: f.rel, name: f.name, depth, expanded: isOpen,
        loading: isOpen && !!childState?.loading && !childState.data,
        // Once loaded, the real contents decide whether a chevron is shown
        hasChildren: childState?.data ? childState.data.folders.length > 0 || (showFiles && childState.data.files.length > 0) : f.hasChildren || showFiles,
      });
      parents.push(parentKey);
      if (isOpen) walk(rootId, f.rel, depth + 1, key);
    }
    if (showFiles) {
      for (const f of files) {
        rows.push({ type: 'file', key: nodeKey(rootId, f.rel), rootId, rel: f.rel, name: f.name, depth });
        parents.push(parentKey);
      }
    }
    if (!folders.length && (!showFiles || !files.length) && depth === 1) {
      rows.push({ type: 'status', key: `${parentKey}#empty`, text: showFiles ? 'Empty folder' : 'No subfolders', depth });
      parents.push(parentKey);
    }
  };

  for (const root of roots) {
    const key = nodeKey(root.id, '');
    const isOpen = !!expanded[key] && root.exists !== false;
    rows.push({
      type: 'root', key, rootId: root.id, rel: '', name: root.name, depth: 0, expanded: isOpen,
      loading: isOpen && !!dirs[key]?.loading && !dirs[key]?.data, missing: root.exists === false, hasChildren: true,
    });
    parents.push(null);
    if (isOpen) walk(root.id, '', 1, key);
  }
  return { rows, parents, missing };
}

/**
 * Folder tree for the sidebar. Folders load lazily as they are expanded, and rows are
 * virtualized against the sidebar's own scroll container, so huge trees stay fast.
 */
export default function FolderTree({ onNavigate }: { onNavigate: () => void }) {
  const roots = useFM((s) => s.roots);
  const expanded = useFM((s) => s.expanded);
  const selectedFolder = useFM((s) => s.selectedFolder);
  const openFile = useFM((s) => s.openFile);
  const showFiles = useFM((s) => s.showFilesInTree);
  const listView = useFM((s) => s.listView);
  const { setExpanded, selectFolder, openFileRef } = useFM.getState();
  const dirs = useDirs((s) => s.dirs);
  const load = useDirs((s) => s.load);

  const { rows, parents, missing } = useMemo(() => flatten(roots, expanded, dirs, showFiles), [roots, expanded, dirs, showFiles]);
  const indexOf = useMemo(() => new Map(rows.map((r, i) => [r.key, i])), [rows]);

  // Lazy loading: fetch the contents of any expanded folder that is visible but not loaded yet
  useEffect(() => {
    for (const [rootId, rel] of missing) void load(rootId, rel);
  }, [missing, load]);

  /* ------------------------------------------------------------ virtualization inside the sidebar <aside> */

  const listRef = useRef<HTMLDivElement>(null);
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const list = listRef.current;
    const aside = list?.closest('aside') as HTMLElement | null;
    if (!list || !aside) return;
    const measure = () => {
      setScrollMargin(list.getBoundingClientRect().top - aside.getBoundingClientRect().top + aside.scrollTop);
    };
    setScrollEl(aside);
    measure();
    // Content above the tree (the Knowledge Base section) changes height as categories open and close
    const ro = new ResizeObserver(measure);
    for (const child of Array.from(aside.children)) ro.observe(child);
    return () => ro.disconnect();
  }, []);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    scrollMargin,
  });

  /* ------------------------------------------------------------ interaction */

  const [focusIndex, setFocusIndex] = useState(-1);
  const [animKey, setAnimKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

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
        onNavigate();
      } else if (row.type === 'file') {
        selectFolder({ rootId: row.rootId, rel: parentRel(row.rel) });
        openFileRef({ rootId: row.rootId, rel: row.rel, name: row.name });
        onNavigate();
      }
    },
    [onNavigate, openFileRef, selectFolder, toggle],
  );

  const openMenu = useCallback(
    (e: React.MouseEvent, row: TreeRow) => {
      e.preventDefault();
      if (row.type === 'status') return;
      const { rootId, rel } = row;
      const items: MenuItem[] =
        row.type === 'file'
          ? [
              { label: 'Open', onSelect: () => activate(row, indexOf.get(row.key) ?? -1) },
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
    [activate, indexOf],
  );

  // Follow selection changes made elsewhere (breadcrumbs, search, file list)
  useEffect(() => {
    if (!selectedKey) return;
    const i = indexOf.get(selectedKey);
    if (i !== undefined) {
      setFocusIndex(i);
      if (scrollEl) virtualizer.scrollToIndex(i, { align: 'auto' });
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

  /* ------------------------------------------------------------ render */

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
      ref={listRef}
      role="tree"
      aria-label="Mapped local folders"
      tabIndex={0}
      aria-activedescendant={focusIndex >= 0 ? `fm-tree-${focusIndex}` : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => focusIndex < 0 && rows.length && setFocusIndex(Math.max(0, selectedKey ? (indexOf.get(selectedKey) ?? 0) : 0))}
      className="relative rounded outline-none"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((v) => {
        const row = rows[v.index];
        const anim = isUnderAnim(v.index) ? v.index - firstAnimIndex : null;
        return (
          <FolderNode
            key={row.key}
            index={v.index}
            row={row}
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: ROW_HEIGHT, transform: `translateY(${v.start - scrollMargin}px)` }}
            selected={row.key === selectedKey || (row.type === 'file' && row.key === openKey)}
            focused={v.index === focusIndex}
            animate={anim}
            onToggle={toggle}
            onActivate={activate}
            onContextMenu={openMenu}
          />
        );
      })}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** Indexed name search results across all mapped folders (plain list; results are capped at 200). */
export function SearchResults({ hits, searching, onOpen, roots }: { hits: SearchHit[]; searching: boolean; onOpen: (h: SearchHit) => void; roots: MappedRoot[] }) {
  const rootName = (id: string) => roots.find((r) => r.id === id)?.name ?? '';
  return (
    <div>
      <p className="px-2 pb-1 text-xs text-gray-400">
        {searching ? 'Searching…' : `${hits.length}${hits.length === 200 ? '+' : ''} result${hits.length === 1 ? '' : 's'}`}
      </p>
      {hits.map((h) => {
        const where = [rootName(h.rootId), ...parentRel(h.rel).split('/').filter(Boolean)].join(' › ');
        return (
          <button
            key={`${h.rootId}:${h.rel}`}
            onClick={() => onOpen(h)}
            title={where}
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            {h.isDir ? <FolderIcon width={15} height={15} className="fm-folder-icon shrink-0" /> : <FileIcon kind={kindOf(h.name)} size={15} />}
            <span className="min-w-0">
              <span className="block truncate text-sm text-gray-700 dark:text-gray-300">{h.name}</span>
              <span className="block truncate text-[11px] text-gray-400">{where}</span>
            </span>
          </button>
        );
      })}
      {!searching && hits.length === 0 && <p className="px-2 py-1 text-xs text-gray-400">No folders or files match.</p>}
    </div>
  );
}
