import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { APP_DATA_DIR, readJson, writeJson } from './app-data';

/**
 * Version history for notes and local files. Before a document is overwritten its
 * previous text is kept as a version, so any edit can be compared and undone.
 *
 * Keys: `kb:<slug>` for Knowledge Base notes, `fs:<rootId>:<path>` for files in mapped folders.
 */

const HISTORY_DIR = path.join(APP_DATA_DIR, 'history');
const MAX_VERSIONS = 100;
/** Auto-saved files keep one version per editing session rather than one per keystroke pause */
export const SESSION_GAP_MS = 10 * 60 * 1000;

export interface VersionInfo {
  id: string;
  at: number;
  size: number;
}

interface Meta {
  key: string;
  label: string;
  versions: VersionInfo[];
}

const dirFor = (key: string) => path.join(HISTORY_DIR, crypto.createHash('sha1').update(key).digest('hex').slice(0, 20));
const metaFile = (key: string) => path.join(dirFor(key), 'meta.json');

function readMeta(key: string): Meta {
  return readJson<Meta>(metaFile(key), { key, label: key, versions: [] });
}

/**
 * Saves `previous` as a version of `key`.
 * With `minGapMs`, nothing is saved if the last version is more recent than that.
 */
export function snapshot(key: string, label: string, previous: string, { minGapMs = 0 } = {}): void {
  if (!previous.trim()) return;
  const meta = readMeta(key);
  const last = meta.versions[meta.versions.length - 1];
  const now = Date.now();
  if (last && minGapMs && now - last.at < minGapMs) return;
  if (last && readVersion(key, last.id) === previous) return;

  const id = `${now}`;
  fs.mkdirSync(dirFor(key), { recursive: true });
  fs.writeFileSync(path.join(dirFor(key), `${id}.txt`), previous, 'utf8');
  meta.label = label;
  meta.versions.push({ id, at: now, size: Buffer.byteLength(previous) });

  while (meta.versions.length > MAX_VERSIONS) {
    const old = meta.versions.shift()!;
    fs.rmSync(path.join(dirFor(key), `${old.id}.txt`), { force: true });
  }
  writeJson(metaFile(key), meta);
}

export function listVersions(key: string): VersionInfo[] {
  return [...readMeta(key).versions].reverse();
}

export function readVersion(key: string, id: string): string | null {
  if (!/^\d+$/.test(id)) return null;
  try {
    return fs.readFileSync(path.join(dirFor(key), `${id}.txt`), 'utf8');
  } catch {
    return null;
  }
}

/** Keeps a renamed or moved document's history attached to it */
export function moveHistory(fromKey: string, toKey: string): void {
  const from = dirFor(fromKey);
  if (!fs.existsSync(from) || fs.existsSync(dirFor(toKey))) return;
  fs.renameSync(from, dirFor(toKey));
  const meta = readMeta(toKey);
  meta.key = toKey;
  writeJson(metaFile(toKey), meta);
}

export const kbKey = (slug: string) => `kb:${slug}`;
export const fsKey = (rootId: string, rel: string) => `fs:${rootId}:${rel}`;
