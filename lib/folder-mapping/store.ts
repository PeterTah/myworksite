'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { fsApi } from './api';
import { nodeKey, parentRel, type DirListing, type MappedRoot, type NodeRef } from './types';

/* ------------------------------------------------------------------ UI state (persisted) */

export type SortBy = 'name' | 'modified';
export type ListView = 'folder' | 'favorites' | 'recent';
/** rich = WYSIWYG editor (Markdown notes only), edit = source, split = source + preview */
export type ViewMode = 'rich' | 'edit' | 'split' | 'preview';

export interface FileRef extends NodeRef {
  name: string;
}

interface UIState {
  roots: MappedRoot[];
  /** Keys (`rootId:rel`) of expanded folders */
  expanded: Record<string, true>;
  selectedFolder: NodeRef | null;
  openFile: FileRef | null;
  sortBy: SortBy;
  sortDir: 'asc' | 'desc';
  listView: ListView;
  viewMode: ViewMode;
  showFilesInTree: boolean;
  favorites: FileRef[];
  recent: (FileRef & { at: number })[];

  setRoots: (roots: MappedRoot[]) => void;
  setExpanded: (key: string, open: boolean) => void;
  /** Expands every ancestor of `ref` (and `ref` itself when includeSelf) so it is visible in the tree */
  expandTo: (ref: NodeRef, includeSelf?: boolean) => void;
  selectFolder: (ref: NodeRef | null) => void;
  openFileRef: (ref: FileRef | null) => void;
  setSort: (by: SortBy) => void;
  setListView: (v: ListView) => void;
  setViewMode: (m: ViewMode) => void;
  toggleFilesInTree: () => void;
  toggleFavorite: (ref: FileRef) => void;
  /** Keeps favorites, recents and selection pointing at the right place after a rename/delete */
  remapPath: (rootId: string, from: string, to: string | null) => void;
}

const MAX_RECENT = 25;
const under = (rel: string, base: string) => rel === base || rel.startsWith(`${base}/`);

export const useFM = create<UIState>()(
  persist(
    (set, get) => ({
      roots: [],
      expanded: {},
      selectedFolder: null,
      openFile: null,
      sortBy: 'name',
      sortDir: 'asc',
      listView: 'folder',
      viewMode: 'rich',
      showFilesInTree: false,
      favorites: [],
      recent: [],

      setRoots: (roots) => set({ roots }),

      setExpanded: (key, open) =>
        set((s) => {
          const expanded = { ...s.expanded };
          if (open) expanded[key] = true;
          else delete expanded[key];
          return { expanded };
        }),

      expandTo: ({ rootId, rel }, includeSelf = false) =>
        set((s) => {
          const expanded = { ...s.expanded, [nodeKey(rootId, '')]: true as const };
          const parts = rel.split('/').filter(Boolean);
          for (let i = 1; i < parts.length + (includeSelf ? 1 : 0); i++) expanded[nodeKey(rootId, parts.slice(0, i).join('/'))] = true;
          return { expanded };
        }),

      selectFolder: (ref) => set({ selectedFolder: ref, listView: 'folder' }),

      openFileRef: (ref) =>
        set((s) => {
          if (!ref) return { openFile: null };
          const recent = [{ ...ref, at: Date.now() }, ...s.recent.filter((r) => !(r.rootId === ref.rootId && r.rel === ref.rel))].slice(0, MAX_RECENT);
          return { openFile: ref, recent };
        }),

      setSort: (by) =>
        set((s) => (s.sortBy === by ? { sortDir: s.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: by, sortDir: by === 'modified' ? 'desc' : 'asc' })),

      setListView: (listView) => set({ listView }),
      setViewMode: (viewMode) => set({ viewMode }),
      toggleFilesInTree: () => set((s) => ({ showFilesInTree: !s.showFilesInTree })),

      toggleFavorite: (ref) =>
        set((s) => {
          const has = s.favorites.some((f) => f.rootId === ref.rootId && f.rel === ref.rel);
          return {
            favorites: has ? s.favorites.filter((f) => !(f.rootId === ref.rootId && f.rel === ref.rel)) : [...s.favorites, ref],
          };
        }),

      remapPath: (rootId, from, to) => {
        const fix = <T extends NodeRef & { name?: string }>(r: T): T | null => {
          if (r.rootId !== rootId || !under(r.rel, from)) return r;
          if (to === null) return null;
          const rel = to + r.rel.slice(from.length);
          return { ...r, rel, ...(r.name !== undefined ? { name: rel.slice(rel.lastIndexOf('/') + 1) } : {}) };
        };
        const s = get();
        set({
          favorites: s.favorites.map(fix).filter(Boolean) as FileRef[],
          recent: s.recent.map(fix).filter(Boolean) as UIState['recent'],
          openFile: s.openFile ? fix(s.openFile) : null,
          selectedFolder: s.selectedFolder ? (fix(s.selectedFolder) ?? { rootId, rel: parentRel(from) }) : null,
        });
      },
    }),
    {
      name: 'folder-mapping-ui',
      version: 2,
      // v2: notes open in the rich text editor; the Modified column (and its sort) is gone
      migrate: (state, version) => {
        const s = state as Partial<UIState>;
        return version < 2 ? { ...s, viewMode: 'rich', sortBy: 'name' } : s;
      },
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        expanded: s.expanded,
        selectedFolder: s.selectedFolder,
        openFile: s.openFile,
        sortBy: s.sortBy,
        sortDir: s.sortDir,
        listView: s.listView,
        viewMode: s.viewMode,
        showFilesInTree: s.showFilesInTree,
        favorites: s.favorites,
        recent: s.recent,
      }),
    },
  ),
);

/* ------------------------------------------------------------------ directory cache (in memory) */

export interface DirState {
  data?: DirListing;
  loading: boolean;
  error?: string;
}

interface DirCache {
  dirs: Record<string, DirState>;
  /** Fetches a folder's children unless already loaded (or `force`) */
  load: (rootId: string, rel: string, force?: boolean) => Promise<void>;
  /** Re-fetches a folder only if it was loaded before (used by the file watcher) */
  refresh: (rootId: string, rel: string) => void;
  dropRoot: (rootId: string) => void;
}

const inflight = new Map<string, Promise<void>>();

export const useDirs = create<DirCache>()((set, get) => ({
  dirs: {},

  load: (rootId, rel, force = false) => {
    const key = nodeKey(rootId, rel);
    const current = get().dirs[key];
    if (!force && (current?.data || current?.error)) return Promise.resolve();
    const running = inflight.get(key);
    if (running) return running;

    set((s) => ({ dirs: { ...s.dirs, [key]: { ...s.dirs[key], loading: true } } }));
    const p = fsApi
      .list(rootId, rel)
      .then((data) => set((s) => ({ dirs: { ...s.dirs, [key]: { data, loading: false } } })))
      .catch((e: Error) => set((s) => ({ dirs: { ...s.dirs, [key]: { loading: false, error: e.message } } })))
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  },

  refresh: (rootId, rel) => {
    const key = nodeKey(rootId, rel);
    if (get().dirs[key]) void get().load(rootId, rel, true);
  },

  dropRoot: (rootId) =>
    set((s) => ({ dirs: Object.fromEntries(Object.entries(s.dirs).filter(([k]) => !k.startsWith(`${rootId}:`))) })),
}));
