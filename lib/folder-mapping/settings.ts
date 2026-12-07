import fs from 'fs';
import path from 'path';
import type { MappedRoot } from './types';
import { BUILTIN_KB_ROOT } from './builtin';
import { NOTES_FOLDER_LABEL } from '../app-name';

// Mappings are application settings, stored next to the app so they survive restarts.
const SETTINGS_DIR = path.join(process.cwd(), '.settings');
const SETTINGS_FILE = path.join(SETTINGS_DIR, 'folder-mappings.json');

interface SettingsFile {
  version: 1;
  roots: MappedRoot[];
}

/** The app's own notes folder, always listed first so notes can be browsed like any other folder */
const KB_ROOT: MappedRoot = { id: BUILTIN_KB_ROOT, name: NOTES_FOLDER_LABEL, path: path.join(process.cwd(), 'notes'), addedAt: 0, builtin: true };

export function loadRoots(): MappedRoot[] {
  let roots: MappedRoot[] = [];
  try {
    const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) as SettingsFile;
    roots = Array.isArray(data.roots) ? data.roots : [];
  } catch {
    // no mappings yet
  }
  return [KB_ROOT, ...roots.filter((r) => r.id !== BUILTIN_KB_ROOT)];
}

export function saveRoots(roots: MappedRoot[]): void {
  fs.mkdirSync(SETTINGS_DIR, { recursive: true });
  const data: SettingsFile = { version: 1, roots: roots.filter((r) => !r.builtin && r.id !== BUILTIN_KB_ROOT).map((r) => ({ id: r.id, name: r.name, path: r.path, addedAt: r.addedAt })) };
  // Write to a temp file first so a crash never leaves a half-written settings file
  const tmp = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, SETTINGS_FILE);
}
