import path from 'path';
import crypto from 'crypto';
import { APP_DATA_DIR, readJson, writeJson } from './app-data';
import { getAllNotes, type NoteMetadata } from './notes';
import { ensureIndex, searchIndex, type Snippet } from './search/engine';
import { BUILTIN_VIEWS, type SavedView, type ViewQuery } from './view-query';
import { effectiveStatus, isSR, normalizeStatus } from './sr';

const VIEWS_FILE = path.join(APP_DATA_DIR, 'views.json');

export function listViews(): SavedView[] {
  return [...BUILTIN_VIEWS, ...readJson<SavedView[]>(VIEWS_FILE, [])];
}

export function saveView(name: string, query: ViewQuery, id?: string): SavedView {
  const views = readJson<SavedView[]>(VIEWS_FILE, []);
  const view: SavedView = { id: id && views.some((v) => v.id === id) ? id : crypto.randomBytes(5).toString('hex'), name: name.trim() || 'Untitled view', query };
  writeJson(VIEWS_FILE, [...views.filter((v) => v.id !== view.id), view]);
  return view;
}

export function deleteView(id: string): void {
  writeJson(VIEWS_FILE, readJson<SavedView[]>(VIEWS_FILE, []).filter((v) => v.id !== id));
}

export interface ViewRow extends Partial<NoteMetadata> {
  kind: 'kb' | 'fs';
  href: string;
  title: string;
  location?: string;
  snippet?: Snippet;
}

const has = (v: string | undefined, needle?: string) => !needle || (v ?? '').toLowerCase().includes(needle.toLowerCase());

function matches(n: NoteMetadata, q: ViewQuery, now: number): boolean {
  if (q.category && n.category.toLowerCase() !== q.category.toLowerCase()) return false;
  if (q.subcategory && (n.subcategory ?? '').toLowerCase() !== q.subcategory.toLowerCase()) return false;
  if (q.tags?.length && !q.tags.every((t) => n.tags.some((x) => x.toLowerCase() === t.toLowerCase()))) return false;
  if (q.untagged && n.tags.length) return false;
  if (q.status?.length) {
    // SR notes without a status count as New; saved views may still use the old open / waiting
    const status = isSR(n) ? effectiveStatus(n) : normalizeStatus(n.status) ?? '';
    if (!q.status.some((s) => normalizeStatus(s) === status)) return false;
  }
  if (!has(n.product, q.product) || !has(n.customer, q.customer) || !has(n.version, q.version)) return false;
  if (q.updatedWithinDays) {
    const t = Date.parse(n.updatedAt ?? n.createdAt ?? '');
    if (!t || now - t > q.updatedWithinDays * 86_400_000) return false;
  }
  return true;
}

/** Notes (and optionally local files) matching a view, with search snippets when there is a text query */
export async function runQuery(q: ViewQuery, { allowFiles = true } = {}): Promise<{ rows: ViewRow[]; indexing: boolean }> {
  const includeFs = !!q.includeFiles && allowFiles;
  const now = Date.now();
  const notes = await getAllNotes();
  const bySlug = new Map(notes.map((n) => [n.slug, n]));
  const keep = notes.filter((n) => matches(n, q, now));
  const keepSlugs = new Set(keep.map((n) => n.slug));
  // Filters on note fields exclude local files, which don't have them
  const noteOnly = !!(q.category || q.subcategory || q.tags?.length || q.untagged || q.status?.length || q.product || q.customer || q.version || q.updatedWithinDays);

  let rows: ViewRow[];
  let indexing = false;
  if (q.q?.trim()) {
    indexing = (await ensureIndex({ includeFs })).indexing;
    const hits = searchIndex(q.q, { includeFs: includeFs && !noteOnly, limit: 500, filter: (d) => d.kind === 'fs' || keepSlugs.has(d.slug!) });
    rows = hits.map((h) =>
      h.kind === 'kb'
        ? { ...bySlug.get(h.slug!)!, kind: 'kb', href: h.href, title: h.title, snippet: h.snippet }
        : { kind: 'fs', href: h.href, title: h.title, location: `${h.rootName} / ${h.rel}`, snippet: h.snippet },
    );
  } else {
    rows = keep.map((n) => ({ ...n, kind: 'kb' as const, href: `/kb/${n.slug}` }));
  }

  const sort = q.sort ?? (q.q ? 'relevance' : 'updated');
  if (sort === 'title') rows.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  else if (sort === 'updated') rows.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  return { rows, indexing };
}
