'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { fsApi } from '@/lib/folder-mapping/api';
import { useFM, type ListView } from '@/lib/folder-mapping/store';
import { useFileWatcher } from '@/lib/folder-mapping/useFileWatcher';
import { nodeKey, parentRel, type SearchHit } from '@/lib/folder-mapping/types';
import FolderTree, { SearchResults } from './FolderTree';
import FolderMapper from './FolderMapper';
import { DialogHost, toast } from './Dialogs';
import { ChevronIcon, ClockIcon, ListTreeIcon, PlusIcon, SearchIcon, StarIcon, XIcon } from './Icons';

const COLLAPSED_KEY = 'local-folders-section-collapsed';

/**
 * "Local Folders" — the second section of the left sidebar, below Knowledge Base.
 * Shows mapped folders as an expandable tree; choosing anything opens the /folders workspace.
 * Also hosts the app-wide pieces of the feature: the map dialog, prompts, and live updates.
 */
export default function LocalFoldersSection() {
  const router = useRouter();
  const pathname = usePathname();
  const roots = useFM((s) => s.roots);
  const listView = useFM((s) => s.listView);
  const onWorkspace = pathname === '/folders';
  const live = useFileWatcher();

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const [mapper, setMapper] = useState<{ hint?: { path?: string; message?: string } } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const setSectionCollapsed = (v: boolean) => {
    setCollapsed(v);
    localStorage.setItem(COLLAPSED_KEY, v ? '1' : '0');
  };

  useEffect(() => {
    fsApi
      .roots()
      .then((list) => {
        const s = useFM.getState();
        s.setRoots(list);
        // Drop persisted selections that point at folders which are no longer mapped
        const ids = new Set(list.map((r) => r.id));
        if (s.selectedFolder && !ids.has(s.selectedFolder.rootId)) useFM.setState({ selectedFolder: null });
        if (s.openFile && !ids.has(s.openFile.rootId)) useFM.setState({ openFile: null });
      })
      .catch((e: Error) => toast(e.message, 'error'));
  }, []);

  /** Brings the user to the workspace after a selection made from another page. */
  const navigate = useCallback(() => {
    if (!onWorkspace) router.push('/folders');
  }, [onWorkspace, router]);

  const showView = (view: ListView) => {
    useFM.getState().setListView(view);
    navigate();
  };

  const allRootKeys = roots.map((r) => nodeKey(r.id, ''));
  const expanded = useFM((s) => s.expanded);
  const anyExpanded = allRootKeys.some((k) => expanded[k]);
  const showFiles = useFM((s) => s.showFilesInTree);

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
    const { expandTo, selectFolder, openFileRef } = useFM.getState();
    if (h.isDir) {
      expandTo({ rootId: h.rootId, rel: h.rel }, true);
      selectFolder({ rootId: h.rootId, rel: h.rel });
    } else {
      expandTo({ rootId: h.rootId, rel: h.rel });
      selectFolder({ rootId: h.rootId, rel: parentRel(h.rel) });
      openFileRef({ rootId: h.rootId, rel: h.rel, name: h.name });
    }
    clearSearch();
    navigate();
  };

  /* ------------------------------------------------------------ drag & drop mapping */

  const onDrop = (e: React.DragEvent) => {
    setDragOver(false);
    const text = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).trim().split('\n')[0];
    const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
    if (!text && !entry) return;
    e.preventDefault();
    if (text && /^([a-zA-Z]:[\\/]|\\\\|\/|file:)/.test(text)) {
      setMapper({ hint: { path: decodeURI(text.replace(/^file:\/\/\/([a-zA-Z]:)/, '$1').replace(/^file:\/\//, '')) } });
    } else if (entry) {
      setMapper({
        hint: {
          message: entry.isDirectory
            ? `Browsers don't share the full location of a dropped folder. Click "Browse for a folder…" and choose "${entry.name}", or paste its path below.`
            : 'Drop a folder rather than a file, or paste a folder path below.',
        },
      });
    }
  };

  const iconBtn = 'p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-white dark:hover:bg-gray-800';

  return (
    <section
      aria-label="Local folders"
      className={`fm mt-4 rounded-md text-inherit transition-shadow ${dragOver ? 'ring-2 ring-blue-500 ring-offset-4 ring-offset-white dark:ring-offset-gray-900' : ''}`}
      onDragOver={(e) => {
        // Only external drops (files or text); note cards dragged within the app are ignored
        if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="group mb-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSectionCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          className="flex min-w-0 items-center gap-1 pl-2 text-left"
        >
          <ChevronIcon width={12} height={12} strokeWidth={2.5} className={`fm-chevron shrink-0 text-gray-400 ${collapsed ? '' : 'rotate-90'}`} />
          <h2 className="eyebrow truncate whitespace-nowrap">Local Folders</h2>
          <span
            className={`ml-1 h-1.5 w-1.5 shrink-0 rounded-full ${live ? 'bg-emerald-400' : 'bg-amber-400'}`}
            title={live ? 'Watching mapped folders for changes' : 'Live updates disconnected; reconnecting…'}
          />
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {roots.length > 0 && !collapsed && (
            <span className="hidden items-center gap-1 group-hover:flex group-focus-within:flex">
              <button
                type="button"
                onClick={() => useFM.getState().toggleFilesInTree()}
                title={showFiles ? 'Hide files in tree' : 'Show files in tree'}
                aria-pressed={showFiles}
                className={`${iconBtn} ${showFiles ? 'text-blue-600' : ''}`}
              >
                <ListTreeIcon width={14} height={14} />
              </button>
              <button
                type="button"
                onClick={() => allRootKeys.forEach((k) => useFM.getState().setExpanded(k, !anyExpanded))}
                title={anyExpanded ? 'Collapse all' : 'Expand all'}
                aria-label={anyExpanded ? 'Collapse all' : 'Expand all'}
                className={iconBtn}
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <path d={anyExpanded ? 'm7 20 5-5 5 5M7 4l5 5 5-5' : 'm7 15 5 5 5-5M7 9l5-5 5 5'} />
                </svg>
              </button>
            </span>
          )}
          <button type="button" onClick={() => setMapper({})} title="Map a local folder" aria-label="Map a local folder" className={`${iconBtn} mr-3`}>
            <PlusIcon width={15} height={15} strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {roots.length > 0 && (
            <>
              <div className="relative mb-2">
                <SearchIcon width={13} height={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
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
                  aria-label="Search local folders and files"
                  className="w-full rounded-lg border border-gray-200 bg-white py-1 pl-7 pr-6 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800"
                />
                {query && (
                  <button onClick={clearSearch} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                    <XIcon width={12} height={12} />
                  </button>
                )}
              </div>

              {query.trim() && hits !== null ? (
                <SearchResults hits={hits} searching={searching} onOpen={openHit} roots={roots} />
              ) : (
                <>
                  <div className="mb-1 space-y-0.5">
                    {([
                      ['favorites', 'Favorites', <StarIcon key="s" width={14} height={14} className="text-amber-400" />],
                      ['recent', 'Recently opened', <ClockIcon key="c" width={14} height={14} className="text-blue-500" />],
                    ] as const).map(([view, label, icon]) => {
                      const active = onWorkspace && listView === view;
                      return (
                        <button
                          key={view}
                          type="button"
                          onClick={() => showView(view)}
                          className={`side-row flex w-full items-center gap-2 px-2 py-1.5 text-sm ${active ? 'is-active' : ''}`}
                        >
                          {icon}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <FolderTree onNavigate={navigate} />
                </>
              )}
            </>
          )}
          {/* Until a folder of your own is mapped (the notes folder is always listed) */}
          {roots.every((r) => r.builtin) && (
            <button
              type="button"
              onClick={() => setMapper({})}
              className="mt-2 flex w-full items-center gap-2.5 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-3 text-left text-[13px] leading-[19px] text-gray-500 hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400"
            >
              <svg className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5" />
              </svg>
              Map a folder or drop a path here
            </button>
          )}
        </>
      )}

      <FolderMapper
        open={!!mapper}
        hint={mapper?.hint}
        onClose={() => setMapper(null)}
        // The dialog selects the newly mapped folder; show it in the workspace
        onMapped={navigate}
      />
      <DialogHost />
    </section>
  );
}
