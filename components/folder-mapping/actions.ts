'use client';

import { fsApi } from '@/lib/folder-mapping/api';
import { useDirs, useFM } from '@/lib/folder-mapping/store';
import { baseName, nodeKey, parentRel } from '@/lib/folder-mapping/types';
import { confirmAction, promptText, toast } from './Dialogs';

/** File operations shared by the folder tree and the file list. */

const fail = (e: unknown) => toast((e as Error).message, 'error');

export function absolutePath(rootId: string, rel: string): string {
  const root = useFM.getState().roots.find((r) => r.id === rootId);
  if (!root) return rel;
  const sep = root.path.includes('\\') ? '\\' : '/';
  return rel ? `${root.path.replace(/[\\/]$/, '')}${sep}${rel.split('/').join(sep)}` : root.path;
}

export async function copyPath(rootId: string, rel: string) {
  try {
    await navigator.clipboard.writeText(absolutePath(rootId, rel));
    toast('Path copied');
  } catch {
    toast('Could not copy to the clipboard', 'error');
  }
}

export async function createIn(rootId: string, dir: string, isDir: boolean) {
  const name = await promptText({
    title: isDir ? 'New folder' : 'New file',
    value: isDir ? 'New folder' : 'Untitled.md',
    selectTo: isDir ? undefined : 'Untitled'.length,
    okLabel: 'Create',
  });
  if (!name) return;
  try {
    const rel = await fsApi.create(rootId, dir, name, isDir);
    await useDirs.getState().load(rootId, dir, true);
    const fm = useFM.getState();
    fm.setExpanded(nodeKey(rootId, dir), true);
    if (isDir) fm.selectFolder({ rootId, rel });
    else {
      fm.selectFolder({ rootId, rel: dir });
      fm.openFileRef({ rootId, rel, name: baseName(rel) });
    }
  } catch (e) {
    fail(e);
  }
}

export async function renameItem(rootId: string, rel: string, isDir: boolean) {
  const current = baseName(rel);
  const dot = current.lastIndexOf('.');
  const name = await promptText({
    title: isDir ? 'Rename folder' : 'Rename file',
    value: current,
    selectTo: !isDir && dot > 0 ? dot : undefined,
    okLabel: 'Rename',
  });
  if (!name || name === current) return;
  try {
    const next = await fsApi.rename(rootId, rel, name);
    useFM.getState().remapPath(rootId, rel, next);
    if (isDir) {
      // Move the expanded state of the folder and its descendants to the new path
      const fm = useFM.getState();
      const from = nodeKey(rootId, rel);
      const expanded: Record<string, true> = {};
      for (const k of Object.keys(fm.expanded)) {
        expanded[k === from || k.startsWith(`${from}/`) ? nodeKey(rootId, next) + k.slice(from.length) : k] = true;
      }
      useFM.setState({ expanded });
    }
    await useDirs.getState().load(rootId, parentRel(rel), true);
  } catch (e) {
    fail(e);
  }
}

export async function deleteItems(rootId: string, rels: string[], names: string[]) {
  if (!rels.length) return;
  const ok = await confirmAction({
    title: rels.length === 1 ? `Delete "${names[0]}"?` : `Delete ${rels.length} items?`,
    message: 'Moved to the Trash, where you can restore it for 30 days.',
    okLabel: 'Move to trash',
    danger: true,
  });
  if (!ok) return;
  try {
    await fsApi.remove(rootId, rels);
    for (const rel of rels) useFM.getState().remapPath(rootId, rel, null);
    const parents = new Set(rels.map(parentRel));
    await Promise.all([...parents].map((p) => useDirs.getState().load(rootId, p, true)));
  } catch (e) {
    fail(e);
  }
}

export async function unmapRoot(rootId: string) {
  const fm = useFM.getState();
  const root = fm.roots.find((r) => r.id === rootId);
  if (!root) return;
  const ok = await confirmAction({
    title: `Remove "${root.name}" from the app?`,
    message: `${root.path}\n\nFiles on your disk are not touched.`,
    okLabel: 'Unmap',
  });
  if (!ok) return;
  try {
    const roots = await fsApi.unmap(rootId);
    useDirs.getState().dropRoot(rootId);
    useFM.setState((s) => ({
      roots,
      expanded: Object.fromEntries(Object.entries(s.expanded).filter(([k]) => !k.startsWith(`${rootId}:`))),
      selectedFolder: s.selectedFolder?.rootId === rootId ? null : s.selectedFolder,
      openFile: s.openFile?.rootId === rootId ? null : s.openFile,
      favorites: s.favorites.filter((f) => f.rootId !== rootId),
      recent: s.recent.filter((f) => f.rootId !== rootId),
    }));
  } catch (e) {
    fail(e);
  }
}

export async function relabelRoot(rootId: string) {
  const root = useFM.getState().roots.find((r) => r.id === rootId);
  if (!root) return;
  const name = await promptText({ title: 'Rename mapping', message: 'Changes the label shown in the tree only.', value: root.name, okLabel: 'Save' });
  if (!name) return;
  try {
    useFM.getState().setRoots(await fsApi.relabel(rootId, name));
  } catch (e) {
    fail(e);
  }
}
