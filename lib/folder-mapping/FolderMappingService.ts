import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { loadRoots, saveRoots } from './settings';
import { extOf } from './file-types';
import { BUILTIN_KB_ROOT, historyKeyFor } from './builtin';
import { moveHistory, snapshot, SESSION_GAP_MS } from '../history';
import { moveToTrash } from '../trash';
import type { DirListing, FileContent, FileEntry, FolderEntry, MappedRoot, SearchHit } from './types';
import { NOTES_FOLDER_LABEL } from '../app-name';

/**
 * Server-side access to mapped local folders. Every path the browser sends is
 * relative to a mapped root and is checked to stay inside that root.
 */

/** Names never shown in the tree, the file list or search */
const IGNORED = new Set(['node_modules', '.git', '.svn', '.hg', '$RECYCLE.BIN', 'System Volume Information', '.DS_Store', 'Thumbs.db', 'desktop.ini']);
export const isIgnored = (name: string) => IGNORED.has(name) || name.startsWith('.') || name.startsWith('~$');

export const MAX_TEXT_BYTES = 5 * 1024 * 1024;
const MAX_INDEX_ENTRIES = 250_000;

const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';
const norm = (p: string) => (caseInsensitive ? p.toLowerCase() : p);

export class FsError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// ---------------------------------------------------------------- mappings

export function listRoots(): MappedRoot[] {
  return loadRoots().map((r) => ({ ...r, exists: fs.existsSync(r.path) }));
}

export function getRoot(rootId: string): MappedRoot {
  const root = loadRoots().find((r) => r.id === rootId);
  if (!root) throw new FsError('Mapped folder not found', 404);
  return root;
}

const rootIdFor = (absPath: string) => crypto.createHash('sha1').update(norm(absPath)).digest('hex').slice(0, 12);

export async function addRoot(input: string): Promise<MappedRoot> {
  const raw = input.trim().replace(/^"(.*)"$/, '$1').replace(/^file:\/\/\/?/, '');
  if (!raw || !path.isAbsolute(raw)) throw new FsError('Enter an absolute folder path');
  let abs = path.resolve(raw);
  const stat = await fsp.stat(abs).catch(() => null);
  if (!stat) throw new FsError('Folder does not exist', 404);
  if (!stat.isDirectory()) throw new FsError('That path is a file, not a folder');
  abs = await fsp.realpath(abs);

  const roots = loadRoots();
  const id = rootIdFor(abs);
  const existing = roots.find((r) => r.id === id);
  if (existing) return { ...existing, exists: true };

  const root: MappedRoot = { id, name: path.basename(abs) || abs, path: abs, addedAt: Date.now() };
  saveRoots([...roots, root]);
  return { ...root, exists: true };
}

export function removeRoot(rootId: string): void {
  if (rootId === BUILTIN_KB_ROOT) throw new FsError(`The ${NOTES_FOLDER_LABEL} folder is always available and cannot be removed`);
  saveRoots(loadRoots().filter((r) => r.id !== rootId));
  indexes.delete(rootId);
}

export function renameRootLabel(rootId: string, name: string): void {
  if (rootId === BUILTIN_KB_ROOT) throw new FsError(`The ${NOTES_FOLDER_LABEL} folder cannot be renamed`);
  const roots = loadRoots();
  const root = roots.find((r) => r.id === rootId);
  if (!root) throw new FsError('Mapped folder not found', 404);
  root.name = name.trim() || path.basename(root.path);
  saveRoots(roots);
}

// ---------------------------------------------------------------- path safety

function isInside(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent.endsWith(path.sep) ? parent : parent + path.sep);
  return c === norm(parent) || c.startsWith(p);
}

/** Absolute path for `rel` inside the root, rejecting traversal and symlink escapes. */
export async function resolveSafe(rootId: string, rel: string): Promise<{ root: MappedRoot; abs: string }> {
  const root = getRoot(rootId);
  if (rel.includes('\0')) throw new FsError('Invalid path');
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  if (parts.some((p) => p === '..' || p === '.')) throw new FsError('Invalid path');
  const abs = path.join(root.path, ...parts);
  if (!isInside(abs, root.path)) throw new FsError('Path is outside the mapped folder', 403);

  // Follow symlinks on the nearest existing ancestor and make sure it is still inside the root
  let probe = abs;
  for (;;) {
    const real = await fsp.realpath(probe).catch(() => null);
    if (real) {
      const realRoot = await fsp.realpath(root.path).catch(() => root.path);
      if (!isInside(real, realRoot)) throw new FsError('Path is outside the mapped folder', 403);
      break;
    }
    const up = path.dirname(probe);
    if (up === probe || !isInside(up, root.path)) break;
    probe = up;
  }
  return { root, abs };
}

export function toRel(rootPath: string, abs: string): string {
  return path.relative(rootPath, abs).split(path.sep).join('/');
}

// ---------------------------------------------------------------- listing

async function hasSubfolders(dir: string): Promise<boolean> {
  let handle: fs.Dir | null = null;
  try {
    handle = await fsp.opendir(dir, { bufferSize: 64 });
    for await (const d of handle) {
      if (d.isDirectory() && !isIgnored(d.name)) {
        return true;
      }
    }
    handle = null; // the iterator closes the handle when it finishes
    return false;
  } catch {
    return false;
  } finally {
    await handle?.close().catch(() => {});
  }
}

export async function listDir(rootId: string, rel: string): Promise<DirListing> {
  const { abs } = await resolveSafe(rootId, rel);
  const dirents = await fsp.readdir(abs, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    throw new FsError(e.code === 'ENOENT' ? 'Folder no longer exists' : `Cannot read folder (${e.code})`, e.code === 'ENOENT' ? 404 : 500);
  });
  const prefix = rel ? `${rel}/` : '';
  const folders: FolderEntry[] = [];
  const files: FileEntry[] = [];

  await Promise.all(
    dirents
      .filter((d) => !isIgnored(d.name))
      .map(async (d) => {
        const full = path.join(abs, d.name);
        if (d.isDirectory()) {
          folders.push({ name: d.name, rel: prefix + d.name, hasChildren: await hasSubfolders(full) });
        } else if (d.isFile() || d.isSymbolicLink()) {
          const st = await fsp.stat(full).catch(() => null);
          if (!st) return;
          if (st.isDirectory()) {
            folders.push({ name: d.name, rel: prefix + d.name, hasChildren: true });
          } else {
            files.push({ name: d.name, rel: prefix + d.name, ext: extOf(d.name), size: st.size, mtime: st.mtimeMs });
          }
        }
      }),
  );

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  folders.sort(byName);
  files.sort(byName);
  return { rootId, rel, folders, files };
}

// ---------------------------------------------------------------- file contents

export async function readText(rootId: string, rel: string): Promise<FileContent> {
  const { abs } = await resolveSafe(rootId, rel);
  const st = await fsp.stat(abs).catch(() => null);
  if (!st || !st.isFile()) throw new FsError('File not found', 404);
  if (st.size > MAX_TEXT_BYTES) throw new FsError('File is too large to open as text (over 5 MB)', 413);
  const content = (await fsp.readFile(abs, 'utf8')).replace(/^﻿/, '');
  return { content, mtime: st.mtimeMs, size: st.size };
}

export async function readBytes(rootId: string, rel: string): Promise<{ data: Buffer; mtime: number }> {
  const { abs } = await resolveSafe(rootId, rel);
  const st = await fsp.stat(abs).catch(() => null);
  if (!st || !st.isFile()) throw new FsError('File not found', 404);
  return { data: await fsp.readFile(abs), mtime: st.mtimeMs };
}

/**
 * Writes a text file. When `expectedMtime` is given and the file changed on disk
 * since it was loaded, nothing is written and a 409 is raised.
 */
export async function writeText(rootId: string, rel: string, content: string, expectedMtime?: number): Promise<{ mtime: number }> {
  const { abs } = await resolveSafe(rootId, rel);
  const st = await fsp.stat(abs).catch(() => null);
  if (st && !st.isFile()) throw new FsError('Not a file');
  if (st && expectedMtime !== undefined && Math.abs(st.mtimeMs - expectedMtime) > 1) {
    throw new FsError('File changed on disk', 409);
  }
  // Keep what was there as a version (one per editing session, since edits auto-save)
  if (st) {
    const previous = await fsp.readFile(abs, 'utf8').catch(() => null);
    if (previous !== null && previous !== content) {
      try {
        snapshot(historyKey(rootId, rel), baseNameOf(rel), previous, { minGapMs: SESSION_GAP_MS });
      } catch {
        // History is best effort; never block a save
      }
    }
  }
  await fsp.writeFile(abs, content, 'utf8');
  const after = await fsp.stat(abs);
  return { mtime: after.mtimeMs };
}

const baseNameOf = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1);

/** Notes in the Knowledge Base folder share their history with the note editor */
export const historyKey = historyKeyFor;

// ---------------------------------------------------------------- file operations

function checkName(name: string): string {
  const n = name.trim();
  if (!n || n === '.' || n === '..' || /[\\/:*?"<>|\0]/.test(n)) throw new FsError('Invalid name');
  return n;
}

export async function createEntry(rootId: string, dirRel: string, name: string, isDir: boolean): Promise<string> {
  const n = checkName(name);
  const rel = dirRel ? `${dirRel}/${n}` : n;
  const { abs } = await resolveSafe(rootId, rel);
  if (fs.existsSync(abs)) throw new FsError('An item with that name already exists', 409);
  if (isDir) await fsp.mkdir(abs);
  else await fsp.writeFile(abs, '', { flag: 'wx' });
  return rel;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/**
 * Saves an image pasted or dropped into a note as `<dirRel>/assets/<name>`, picking a
 * free name ("shot.png", "shot-1.png", ...). Returns the new file's path in the root.
 */
export async function saveImage(rootId: string, dirRel: string, name: string, base64: string): Promise<string> {
  let n = checkName(name).replace(/\s+/g, '-');
  if (!IMAGE_EXT.test(n)) throw new FsError('Only image files can be added to a note');
  const data = Buffer.from(base64, 'base64');
  if (!data.length) throw new FsError('Empty image');
  if (data.length > MAX_IMAGE_BYTES) throw new FsError('Image is larger than 20 MB', 413);

  const assetsRel = dirRel ? `${dirRel}/assets` : 'assets';
  const { abs: assetsAbs } = await resolveSafe(rootId, assetsRel);
  await fsp.mkdir(assetsAbs, { recursive: true });
  const dot = n.lastIndexOf('.');
  const stem = n.slice(0, dot);
  const ext = n.slice(dot);
  for (let i = 0; ; i++) {
    n = i ? `${stem}-${i}${ext}` : `${stem}${ext}`;
    const { abs } = await resolveSafe(rootId, `${assetsRel}/${n}`);
    try {
      await fsp.writeFile(abs, data, { flag: 'wx' });
      return `${assetsRel}/${n}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || i > 999) throw e;
    }
  }
}

export async function renameEntry(rootId: string, rel: string, newName: string): Promise<string> {
  if (!rel) throw new FsError('Cannot rename the mapped folder itself');
  const n = checkName(newName);
  const { abs } = await resolveSafe(rootId, rel);
  const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  const nextRel = parent ? `${parent}/${n}` : n;
  const { abs: target } = await resolveSafe(rootId, nextRel);
  // Allow case-only renames on case-insensitive file systems
  if (fs.existsSync(target) && norm(target) !== norm(abs)) throw new FsError('An item with that name already exists', 409);
  await fsp.rename(abs, target);
  moveHistory(historyKey(rootId, rel), historyKey(rootId, nextRel));
  return nextRel;
}

export async function deleteEntries(rootId: string, rels: string[]): Promise<void> {
  for (const rel of rels) {
    if (!rel) throw new FsError('Cannot delete the mapped folder itself');
    const { root, abs } = await resolveSafe(rootId, rel);
    // Moved to the app's trash (restorable for 30 days) rather than erased
    await moveToTrash(abs, { kind: 'fs', title: baseNameOf(rel), origin: rel, rootId, rootName: root.name });
  }
}

// ---------------------------------------------------------------- search index

interface IndexEntry {
  rel: string;
  lname: string;
  name: string;
  isDir: boolean;
}

interface RootIndex {
  entries: IndexEntry[];
  building: Promise<void> | null;
  dirty: boolean;
  truncated: boolean;
}

const g = globalThis as unknown as { __fmIndexes?: Map<string, RootIndex> };
const indexes: Map<string, RootIndex> = (g.__fmIndexes ??= new Map());

/** Recursively scans a mapped root and records every folder and file name. */
async function buildIndex(root: MappedRoot, idx: RootIndex): Promise<void> {
  const entries: IndexEntry[] = [];
  const queue: string[] = [root.path];
  let truncated = false;
  while (queue.length) {
    const dir = queue.shift()!;
    const dirents = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const d of dirents) {
      if (isIgnored(d.name)) continue;
      const full = path.join(dir, d.name);
      const isDir = d.isDirectory();
      entries.push({ rel: toRel(root.path, full), name: d.name, lname: d.name.toLowerCase(), isDir });
      if (isDir) queue.push(full);
      if (entries.length >= MAX_INDEX_ENTRIES) {
        truncated = true;
        queue.length = 0;
        break;
      }
    }
  }
  idx.entries = entries;
  idx.truncated = truncated;
}

async function ensureIndex(root: MappedRoot): Promise<RootIndex> {
  let idx = indexes.get(root.id);
  if (!idx) {
    idx = { entries: [], building: null, dirty: true, truncated: false };
    indexes.set(root.id, idx);
  }
  if (idx.dirty && !idx.building) {
    idx.dirty = false;
    const target = idx;
    target.building = buildIndex(root, target).finally(() => {
      target.building = null;
    });
  }
  // Wait for the first build; later rebuilds run in the background and searches use the previous index
  if (idx.building && idx.entries.length === 0) await idx.building;
  return idx;
}

/** Called by the file watcher whenever anything under the root changes. */
export function markIndexDirty(rootId: string): void {
  const idx = indexes.get(rootId);
  if (idx) idx.dirty = true;
}

/** Starts the recursive scan for a root without waiting for it. */
export function warmIndex(rootId: string): void {
  const root = loadRoots().find((r) => r.id === rootId);
  if (root) void ensureIndex(root);
}

export async function search(query: string, limit = 200): Promise<{ hits: SearchHit[]; truncated: boolean }> {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return { hits: [], truncated: false };

  const scored: { hit: SearchHit; score: number }[] = [];
  let truncated = false;
  for (const root of loadRoots()) {
    if (!fs.existsSync(root.path)) continue;
    const idx = await ensureIndex(root);
    truncated ||= idx.truncated;
    for (const e of idx.entries) {
      if (!tokens.every((t) => e.lname.includes(t))) continue;
      let score = 0;
      if (e.lname === tokens[0]) score += 100;
      else if (e.lname.startsWith(tokens[0])) score += 50;
      if (e.isDir) score += 10;
      score -= e.rel.split('/').length; // prefer shallower matches
      scored.push({ hit: { rootId: root.id, rel: e.rel, name: e.name, isDir: e.isDir }, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.hit.name.localeCompare(b.hit.name));
  return { hits: scored.slice(0, limit).map((s) => s.hit), truncated };
}

export async function indexStats(rootId: string): Promise<{ folders: number; files: number }> {
  const idx = await ensureIndex(getRoot(rootId));
  let folders = 0;
  for (const e of idx.entries) if (e.isDir) folders++;
  return { folders, files: idx.entries.length - folders };
}
