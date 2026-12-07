import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { APP_DATA_DIR, moveAcrossDevices, readJson, writeJson } from './app-data';

/**
 * Deleted notes and local files are moved here instead of being erased.
 * Items are kept for RETENTION_DAYS and can be restored to where they were.
 */

const TRASH_DIR = path.join(APP_DATA_DIR, 'trash');
const INDEX_FILE = path.join(TRASH_DIR, 'index.json');
export const RETENTION_DAYS = 30;

export interface TrashItem {
  id: string;
  kind: 'kb' | 'fs';
  /** Note title, or the file/folder name */
  title: string;
  /** kb: the note slug; fs: path inside the mapped folder */
  origin: string;
  rootId?: string;
  /** Folder label shown in the UI for local files */
  rootName?: string;
  isDir: boolean;
  deletedAt: number;
}

const readIndex = () => readJson<TrashItem[]>(INDEX_FILE, []);
const itemDir = (id: string) => path.join(TRASH_DIR, id);

/** Path of the stored copy of a trashed item */
export function storedPath(item: TrashItem): string {
  return path.join(itemDir(item.id), path.basename(item.kind === 'kb' ? `${item.origin}.md` : item.origin));
}

export async function moveToTrash(abs: string, info: Omit<TrashItem, 'id' | 'deletedAt' | 'isDir'>): Promise<TrashItem> {
  const stat = await fs.promises.stat(abs);
  const item: TrashItem = { ...info, id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, isDir: stat.isDirectory(), deletedAt: Date.now() };
  await moveAcrossDevices(abs, storedPath(item));
  writeJson(INDEX_FILE, [...readIndex(), item]);
  return item;
}

export function listTrash(): TrashItem[] {
  purgeExpired();
  return readIndex().sort((a, b) => b.deletedAt - a.deletedAt);
}

export function getTrashItem(id: string): TrashItem | undefined {
  return readIndex().find((i) => i.id === id);
}

/** Moves the stored copy to `target` (which must not exist) and forgets the item */
export async function restoreTo(item: TrashItem, target: string): Promise<void> {
  if (fs.existsSync(target)) throw new Error('Something with that name already exists in the original location');
  await moveAcrossDevices(storedPath(item), target);
  await fs.promises.rm(itemDir(item.id), { recursive: true, force: true });
  writeJson(INDEX_FILE, readIndex().filter((i) => i.id !== item.id));
}

export async function deleteForever(id: string): Promise<void> {
  await fs.promises.rm(itemDir(id), { recursive: true, force: true });
  writeJson(INDEX_FILE, readIndex().filter((i) => i.id !== id));
}

export async function emptyTrash(ids?: string[]): Promise<void> {
  for (const item of readIndex()) if (!ids || ids.includes(item.id)) await deleteForever(item.id);
}

function purgeExpired() {
  const cutoff = Date.now() - RETENTION_DAYS * 86_400_000;
  const index = readIndex();
  const keep = index.filter((i) => i.deletedAt >= cutoff);
  if (keep.length === index.length) return;
  for (const i of index) if (i.deletedAt < cutoff) fs.rmSync(itemDir(i.id), { recursive: true, force: true });
  writeJson(INDEX_FILE, keep);
}
