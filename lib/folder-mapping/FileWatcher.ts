import fs from 'fs';
import path from 'path';
import { listRoots, markIndexDirty, isIgnored } from './FolderMappingService';
import type { ChangeEvent, MappedRoot } from './types';
import { markFsDirty } from '../search/engine';

/**
 * Watches every mapped root recursively and pushes coalesced change events to
 * subscribers (the SSE route). One watcher per root is shared by all browser tabs.
 */

type Listener = (events: ChangeEvent[]) => void;

interface WatcherState {
  watchers: Map<string, fs.FSWatcher>;
  listeners: Set<Listener>;
  pending: Map<string, { dirs: Set<string>; files: Set<string>; rootMissing: boolean }>;
  timer: NodeJS.Timeout | null;
}

// Kept on globalThis so dev-server hot reloads don't leak watchers
const g = globalThis as unknown as { __fmWatcher?: WatcherState };
const state: WatcherState = (g.__fmWatcher ??= {
  watchers: new Map(),
  listeners: new Set(),
  pending: new Map(),
  timer: null,
});

const DEBOUNCE_MS = 150;

function queue(rootId: string, change: { dir?: string; file?: string; rootMissing?: boolean }) {
  let p = state.pending.get(rootId);
  if (!p) {
    p = { dirs: new Set(), files: new Set(), rootMissing: false };
    state.pending.set(rootId, p);
  }
  if (change.dir !== undefined) p.dirs.add(change.dir);
  if (change.file !== undefined) p.files.add(change.file);
  if (change.rootMissing) p.rootMissing = true;

  state.timer ??= setTimeout(flush, DEBOUNCE_MS);
}

function flush() {
  state.timer = null;
  const events: ChangeEvent[] = [];
  for (const [rootId, p] of state.pending) {
    markIndexDirty(rootId);
    markFsDirty(rootId);
    events.push({ rootId, dirs: [...p.dirs], files: [...p.files], rootMissing: p.rootMissing || undefined });
  }
  state.pending.clear();
  if (events.length) for (const l of state.listeners) l(events);
}

function watchRoot(root: MappedRoot) {
  if (state.watchers.has(root.id) || !fs.existsSync(root.path)) return;
  try {
    const w = fs.watch(root.path, { recursive: true, persistent: false }, (_type, filename) => {
      if (!filename) {
        queue(root.id, { dir: '' });
        return;
      }
      const rel = filename.toString().split(path.sep).join('/');
      if (rel.split('/').some(isIgnored)) return;
      const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      // A change to `rel` alters the listing of its parent, and possibly the file itself
      queue(root.id, { dir, file: rel });
      // If `rel` is a folder, its own listing may have changed too (e.g. created with contents)
      queue(root.id, { dir: rel });
    });
    w.on('error', () => {
      w.close();
      state.watchers.delete(root.id);
      queue(root.id, { rootMissing: !fs.existsSync(root.path), dir: '' });
    });
    state.watchers.set(root.id, w);
  } catch {
    // Unsupported file system (e.g. some network drives): the UI still works, just without live updates
  }
}

/** Starts watchers for new mappings and stops watchers for removed ones. */
export function syncWatchers() {
  const roots = listRoots();
  const ids = new Set(roots.map((r) => r.id));
  for (const [id, w] of state.watchers) {
    if (!ids.has(id)) {
      w.close();
      state.watchers.delete(id);
    }
  }
  for (const r of roots) watchRoot(r);
}

export function subscribe(listener: Listener): () => void {
  state.listeners.add(listener);
  syncWatchers();
  return () => {
    state.listeners.delete(listener);
    if (state.listeners.size === 0) {
      for (const w of state.watchers.values()) w.close();
      state.watchers.clear();
    }
  };
}
