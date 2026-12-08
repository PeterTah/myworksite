import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { NOTES_DIR } from './app-data';
import { kbKey, snapshot } from './history';
import { moveToTrash } from './trash';
import { publish } from './live';
import { renameWikiLinks } from './wikilinks';
import { normalizeStatus } from './sr';

// Resolve a slug to its file, rejecting anything that could escape NOTES_DIR (e.g. "../")
function notePath(slug: string): string {
  if (!/^[\w-]+$/.test(slug)) {
    throw new Error(`Invalid note slug: ${slug}`);
  }
  return path.join(NOTES_DIR, `${slug}.md`);
}

/** Structured fields for Service Request (case) notes, stored in the front matter */
export const CASE_FIELDS = ['sr', 'customer', 'product', 'version', 'status', 'resolution', 'severity', 'followUp', 'escalation'] as const;
export type CaseField = (typeof CASE_FIELDS)[number];
export type CaseFields = Partial<Record<CaseField, string>>;

/** A front-matter value as text; YAML turns an unquoted 2026-12-08 into a Date */
function fieldText(v: unknown): string {
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
}

export interface NoteMetadata extends CaseFields {
  slug: string;
  title: string;
  description: string;
  category: string;
  subcategory?: string;
  tags: string[];
  contentType: 'markdown' | 'html';
  createdAt?: string;
  updatedAt?: string;
}

export interface Note extends NoteMetadata {
  content: string;
}

export type NoteInput = Omit<Note, 'slug'> & { slug?: string };

export class NoteConflictError extends Error {
  constructor() {
    super('This note was changed somewhere else after you opened it');
  }
}

/* ------------------------------------------------------------------ reading (cached by file mtime) */

interface Cached {
  mtimeMs: number;
  size: number;
  note: Note;
}

// On globalThis so dev-server reloads keep the cache
const g = globalThis as unknown as { __kbNoteCache?: Map<string, Cached> };
const cache: Map<string, Cached> = (g.__kbNoteCache ??= new Map());

function parseNote(slug: string, raw: string): Note {
  const { data, content } = matter(raw, {});
  const note: Note = {
    slug,
    title: data.title || 'Untitled',
    description: data.description || '',
    category: data.category || 'Uncategorized',
    subcategory: data.subcategory || undefined,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    content,
    contentType: data.contentType === 'html' ? 'html' : 'markdown',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
  for (const f of CASE_FIELDS) if (data[f] !== undefined && data[f] !== null && fieldText(data[f]).trim()) note[f] = fieldText(data[f]).trim();
  // Older notes use open / waiting; read them as the support-workflow statuses
  if (note.status) note.status = normalizeStatus(note.status);
  return note;
}

function readCached(slug: string): Note | null {
  const file = path.join(NOTES_DIR, `${slug}.md`);
  let st: fs.Stats;
  try {
    st = fs.statSync(file);
  } catch {
    cache.delete(slug);
    return null;
  }
  const hit = cache.get(slug);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.note;
  const note = parseNote(slug, fs.readFileSync(file, 'utf-8'));
  cache.set(slug, { mtimeMs: st.mtimeMs, size: st.size, note });
  return note;
}

function listSlugs(): string[] {
  if (!fs.existsSync(NOTES_DIR)) return [];
  return fs
    .readdirSync(NOTES_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.slice(0, -3))
    .filter((s) => /^[\w-]+$/.test(s));
}

const meta = ({ content: _c, ...rest }: Note): NoteMetadata => {
  void _c;
  return rest;
};

/** Every note with its content (cached; only changed files are re-read) */
export function getAllNotesFull(): Note[] {
  const slugs = listSlugs();
  const live = new Set(slugs);
  for (const s of cache.keys()) if (!live.has(s)) cache.delete(s);
  return slugs.map(readCached).filter((n): n is Note => n !== null);
}

export async function getAllNotes(): Promise<NoteMetadata[]> {
  return getAllNotesFull().map(meta);
}

export async function getNoteBySlug(slug: string): Promise<Note | null> {
  if (!/^[\w-]+$/.test(slug)) return null;
  return readCached(slug);
}

export function findNoteByTitle(title: string): NoteMetadata | undefined {
  const t = title.trim().toLowerCase();
  return getAllNotesFull().find((n) => n.title.trim().toLowerCase() === t || n.slug === t);
}

/* ------------------------------------------------------------------ writing */

function writeNoteFile(slug: string, content: string, data: Record<string, unknown>) {
  fs.writeFileSync(notePath(slug), matter.stringify(content, data), 'utf-8');
}

/** Keeps the file's previous text as a version before it is overwritten */
function keepVersion(slug: string, title: string) {
  try {
    snapshot(kbKey(slug), title, fs.readFileSync(notePath(slug), 'utf-8'));
  } catch {
    // No previous version (new note)
  }
}

export async function createNote(note: NoteInput): Promise<Note> {
  fs.mkdirSync(NOTES_DIR, { recursive: true });
  const slug = note.slug || uniqueSlug(generateSlug(note.title));
  const now = new Date().toISOString();
  const contentType = note.contentType || 'markdown';
  writeNoteFile(slug, note.content, toFrontmatter({ ...note, contentType }, now, now));
  publish({ type: 'note', slug, action: 'created', at: Date.now() });
  return { ...note, contentType, slug, createdAt: now, updatedAt: now };
}

/**
 * Saves a note. With `expectedUpdatedAt`, the save is refused (NoteConflictError) when the
 * note changed since that version was loaded, e.g. in another window.
 */
export async function updateNote(slug: string, note: Omit<Note, 'slug'>, opts: { expectedUpdatedAt?: string; by?: string } = {}): Promise<Note | null> {
  const existing = await getNoteBySlug(slug);
  if (!existing) return null;
  if (opts.expectedUpdatedAt !== undefined && existing.updatedAt && existing.updatedAt !== opts.expectedUpdatedAt) {
    throw new NoteConflictError();
  }

  const now = new Date().toISOString();
  keepVersion(slug, existing.title);
  writeNoteFile(slug, note.content, toFrontmatter(note, existing.createdAt || now, now));

  // Renaming a note keeps [[links]] to it working
  if (existing.title.trim() && note.title.trim() && existing.title.trim() !== note.title.trim()) {
    renameLinksEverywhere(existing.title, note.title, slug);
  }
  publish({ type: 'note', slug, action: 'saved', at: Date.now(), by: opts.by });
  return { slug, ...note, createdAt: existing.createdAt || now, updatedAt: now };
}

/** Replaces only the body (front matter kept as is), e.g. for format conversion or adding a link */
export async function saveNoteContent(slug: string, content: string, opts: { contentType?: 'markdown' | 'html'; touch?: boolean } = {}): Promise<boolean> {
  if (!fs.existsSync(notePath(slug))) return false;
  const { data } = matter(fs.readFileSync(notePath(slug), 'utf-8'), {});
  keepVersion(slug, String(data.title ?? slug));
  if (opts.contentType) data.contentType = opts.contentType;
  if (opts.touch) data.updatedAt = new Date().toISOString();
  writeNoteFile(slug, content, data);
  publish({ type: 'note', slug, action: 'saved', at: Date.now() });
  return true;
}

/**
 * Changes case fields (status, follow-up, ...) without touching the body. An empty value removes the field.
 * With `prepend`, that Markdown is also put at the top of the body (an SR case update).
 */
export async function updateCaseFields(slug: string, patch: CaseFields, opts: { prepend?: string } = {}): Promise<boolean> {
  const file = notePath(slug);
  if (!fs.existsSync(file)) return false;
  const { data, content } = matter(fs.readFileSync(file, 'utf-8'), {});
  keepVersion(slug, String(data.title ?? slug));
  for (const [k, v] of Object.entries(patch) as [CaseField, string | undefined][]) {
    if (!CASE_FIELDS.includes(k)) continue;
    if (v?.trim()) data[k] = v.trim();
    else delete data[k];
  }
  data.updatedAt = new Date().toISOString();
  const body = opts.prepend ? `${opts.prepend.trim()}\n\n${content.replace(/^\s+/, '')}` : content;
  writeNoteFile(slug, body, data);
  publish({ type: 'note', slug, action: 'saved', at: Date.now() });
  return true;
}

function renameLinksEverywhere(oldTitle: string, newTitle: string, exceptSlug: string) {
  for (const n of getAllNotesFull()) {
    if (n.slug === exceptSlug) continue;
    const next = renameWikiLinks(n.content, oldTitle, newTitle);
    if (next !== n.content) void saveNoteContent(n.slug, next);
  }
}

// Move a note to another category / sub-category without touching its content or edit date
export async function moveNote(slug: string, category: string, subcategory?: string): Promise<boolean> {
  const filePath = notePath(slug);
  if (!fs.existsSync(filePath)) return false;

  // Passing options bypasses gray-matter's parse cache, so mutating `data` below can't leak into it
  const { data, content } = matter(fs.readFileSync(filePath, 'utf-8'), {});
  data.category = category;
  if (subcategory) data.subcategory = subcategory;
  else delete data.subcategory;

  writeNoteFile(slug, content, data);
  publish({ type: 'note', slug, action: 'saved', at: Date.now() });
  return true;
}

/** Moves the note to the trash (restorable for 30 days) */
export async function deleteNote(slug: string): Promise<boolean> {
  const filePath = notePath(slug);
  const note = await getNoteBySlug(slug);
  if (!note) return false;
  await moveToTrash(filePath, { kind: 'kb', title: note.title, origin: slug });
  cache.delete(slug);
  publish({ type: 'note', slug, action: 'deleted', at: Date.now() });
  return true;
}

/** Path a trashed note is restored to */
export function noteFilePath(slug: string): string {
  return notePath(slug);
}

// Frontmatter written for a note; optional fields are omitted when empty (YAML can't store undefined)
function toFrontmatter(note: Omit<Note, 'slug'>, createdAt: string, updatedAt: string) {
  const data: Record<string, unknown> = {
    title: note.title,
    description: note.description,
    category: note.category,
  };
  if (note.subcategory?.trim()) data.subcategory = note.subcategory.trim();
  data.tags = note.tags || [];
  for (const f of CASE_FIELDS) {
    const v = note[f]?.trim();
    if (v) data[f] = v;
  }
  data.contentType = note.contentType || 'markdown';
  data.createdAt = createdAt;
  data.updatedAt = updatedAt;
  return data;
}

// Append -2, -3, ... so a new note never overwrites an existing one with the same title
export function uniqueSlug(base: string): string {
  let slug = base;
  for (let n = 2; fs.existsSync(path.join(NOTES_DIR, `${slug}.md`)); n++) {
    slug = `${base}-${n}`;
  }
  return slug;
}

// Generate a URL-friendly slug from a title
export function generateSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || `note-${Date.now()}`
  );
}

/* ------------------------------------------------------------------ queries */

// Get notes grouped by category
export async function getNotesByCategory(): Promise<{ category: string; items: NoteMetadata[] }[]> {
  const notes = await getAllNotes();
  const grouped = notes.reduce(
    (acc, note) => {
      const category = note.category || 'Uncategorized';
      (acc[category] ??= []).push(note);
      return acc;
    },
    {} as Record<string, NoteMetadata[]>,
  );
  return Object.entries(grouped).map(([category, items]) => ({ category, items }));
}

// Get all unique tags with how many notes use each
export async function getTagCounts(): Promise<{ tag: string; count: number }[]> {
  const counts = new Map<string, number>();
  for (const n of await getAllNotes()) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' }));
}

export async function getAllTags(): Promise<string[]> {
  return (await getTagCounts()).map((t) => t.tag);
}

// Calculate reading time (average 200 words per minute)
export function calculateReadingTime(content: string): number {
  const words = content
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}

// Get related notes based on category and tags
export async function getRelatedNotes(currentSlug: string, category: string, tags: string[]): Promise<NoteMetadata[]> {
  const allNotes = await getAllNotes();
  return allNotes
    .filter((note) => note.slug !== currentSlug)
    .map((note) => {
      let score = note.category === category ? 2 : 0;
      score += note.tags.filter((tag) => tags.includes(tag)).length;
      return { note, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => item.note);
}

/** Raw file text (front matter included), as stored in version history */
export function readNoteRaw(slug: string): string | null {
  try {
    return fs.readFileSync(notePath(slug), 'utf-8');
  } catch {
    return null;
  }
}

/** Puts back an earlier version of the whole file; the current text becomes a version itself */
export function restoreNoteRaw(slug: string, raw: string): void {
  const current = readNoteRaw(slug);
  if (current !== null) snapshot(kbKey(slug), String(matter(current, {}).data.title ?? slug), current);
  fs.writeFileSync(notePath(slug), raw, 'utf-8');
  publish({ type: 'note', slug, action: 'saved', at: Date.now() });
}
