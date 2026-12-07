import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import MiniSearch, { type SearchResult } from 'minisearch';
import { getAllNotesFull, CASE_FIELDS, type Note, type CaseFields } from '@/lib/notes';
import { contentToText, markdownToText } from '@/lib/plain-text';
import { mentionRegex, normTarget, parseWikiLinks } from '@/lib/wikilinks';
import { loadRoots } from '@/lib/folder-mapping/settings';
import { isIgnored } from '@/lib/folder-mapping/FolderMappingService';
import { BUILTIN_KB_ROOT } from '@/lib/folder-mapping/builtin';
import { extractSignatures, overlap, type Signatures } from './signatures';

/**
 * One full-text index over everything you've written: Knowledge Base notes and the
 * Markdown/text files in mapped local folders. Held in memory and kept current
 * incrementally (notes by file version, local folders by the file watcher).
 */

export interface IndexedDoc extends CaseFields {
  id: string;
  kind: 'kb' | 'fs';
  title: string;
  text: string;
  href: string;
  slug?: string;
  rootId?: string;
  rootName?: string;
  rel?: string;
  category?: string;
  subcategory?: string;
  tags: string[];
  updatedAt?: string;
  mtime?: number;
  /** Normalised [[link]] targets, plus slugs of /kb/ links in HTML notes */
  links: string[];
  slugLinks: string[];
  sig: Signatures;
  /** kb: the cached note object (changes identity when the file changes) */
  src?: Note;
}

export interface Snippet {
  text: string;
  /** [start, end) ranges inside `text` to highlight */
  ranges: [number, number][];
}

export interface SearchHitAll {
  id: string;
  kind: 'kb' | 'fs';
  title: string;
  href: string;
  slug?: string;
  rootId?: string;
  rel?: string;
  rootName?: string;
  category?: string;
  subcategory?: string;
  tags: string[];
  status?: string;
  updatedAt?: string;
  score: number;
  snippet: Snippet;
}

const TEXT_EXT = new Set(['.md', '.markdown', '.txt']);
const MAX_FS_FILES = 5000;
const MAX_FS_BYTES = 1024 * 1024;

interface FsState {
  dirty: boolean;
  building: Promise<void> | null;
  built: boolean;
  builtAt: number;
  truncated: boolean;
}

/** Without a browser window open there is no file watcher, so re-check folders at least this often */
const FS_RECHECK_MS = 2 * 60 * 1000;

interface EngineState {
  mini: MiniSearch<IndexedDoc>;
  docs: Map<string, IndexedDoc>;
  fs: Map<string, FsState>;
}

function createMini() {
  return new MiniSearch<IndexedDoc>({
    idField: 'id',
    fields: ['title', 'tags', 'category', 'subcategory', 'text', 'sr', 'customer', 'product', 'version'],
    extractField: (doc, field) => {
      const v = (doc as unknown as Record<string, unknown>)[field];
      return Array.isArray(v) ? v.join(' ') : ((v as string) ?? '');
    },
  });
}

const g = globalThis as unknown as { __kbSearch?: EngineState };
const state: EngineState = (g.__kbSearch ??= { mini: createMini(), docs: new Map(), fs: new Map() });

function put(doc: IndexedDoc) {
  if (state.docs.has(doc.id)) state.mini.discard(doc.id);
  state.docs.set(doc.id, doc);
  state.mini.add(doc);
}

function drop(id: string) {
  if (!state.docs.has(id)) return;
  state.mini.discard(id);
  state.docs.delete(id);
}

function linksOf(raw: string) {
  const links = parseWikiLinks(raw).map((l) => normTarget(l.target));
  const slugLinks = [...raw.matchAll(/href=["']\/kb\/([\w-]+)/g)].map((m) => m[1]);
  return { links: [...new Set(links)], slugLinks: [...new Set(slugLinks)] };
}

/* ------------------------------------------------------------------ Knowledge Base notes */

function syncKb() {
  const notes = getAllNotesFull();
  const live = new Set<string>();
  for (const n of notes) {
    const id = `kb:${n.slug}`;
    live.add(id);
    if (state.docs.get(id)?.src === n) continue;
    const doc: IndexedDoc = {
      id,
      kind: 'kb',
      title: n.title,
      text: contentToText(n.content, n.contentType),
      href: `/kb/${n.slug}`,
      slug: n.slug,
      category: n.category,
      subcategory: n.subcategory,
      tags: n.tags,
      updatedAt: n.updatedAt,
      ...linksOf(n.content),
      sig: { kbs: [], versions: [], errors: [] },
      src: n,
    };
    for (const f of CASE_FIELDS) if (n[f]) doc[f] = n[f];
    doc.sig = extractSignatures(`${doc.text}\n${n.content.match(/https?:\/\/[^\s"'<>)]+/g)?.join('\n') ?? ''}`);
    put(doc);
  }
  for (const id of [...state.docs.keys()]) if (id.startsWith('kb:') && !live.has(id)) drop(id);
}

/* ------------------------------------------------------------------ local folders */

async function buildRoot(rootId: string, rootPath: string, rootName: string, st: FsState) {
  const seen = new Set<string>();
  const queue = [rootPath];
  let count = 0;
  st.truncated = false;
  while (queue.length) {
    const dir = queue.shift()!;
    const dirents = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const d of dirents) {
      if (isIgnored(d.name)) continue;
      const full = path.join(dir, d.name);
      if (d.isDirectory()) {
        queue.push(full);
        continue;
      }
      if (!TEXT_EXT.has(path.extname(d.name).toLowerCase())) continue;
      if (++count > MAX_FS_FILES) {
        st.truncated = true;
        queue.length = 0;
        break;
      }
      const rel = path.relative(rootPath, full).split(path.sep).join('/');
      const id = `fs:${rootId}:${rel}`;
      seen.add(id);
      const stat = await fsp.stat(full).catch(() => null);
      if (!stat || stat.size > MAX_FS_BYTES) continue;
      if (state.docs.get(id)?.mtime === stat.mtimeMs) continue;
      const raw = await fsp.readFile(full, 'utf8').catch(() => null);
      if (raw === null) continue;
      const isMd = !d.name.toLowerCase().endsWith('.txt');
      const text = isMd ? markdownToText(raw) : raw;
      const fmTitle = isMd ? raw.match(/^---\r?\n[\s\S]*?^title:\s*["']?(.+?)["']?\s*$/m)?.[1] : undefined;
      put({
        id,
        kind: 'fs',
        title: fmTitle ?? d.name.replace(/\.(md|markdown|txt)$/i, ''),
        text,
        href: `/folders?root=${encodeURIComponent(rootId)}&path=${encodeURIComponent(rel)}`,
        rootId,
        rootName,
        rel,
        tags: [],
        mtime: stat.mtimeMs,
        ...linksOf(raw),
        sig: extractSignatures(text),
      });
    }
  }
  for (const id of [...state.docs.keys()]) if (id.startsWith(`fs:${rootId}:`) && !seen.has(id)) drop(id);
}

function syncFs(): Promise<void>[] {
  const roots = loadRoots().filter((r) => r.id !== BUILTIN_KB_ROOT && fs.existsSync(r.path));
  const ids = new Set(roots.map((r) => r.id));
  // Forget folders that were unmapped
  for (const id of [...state.docs.keys()]) {
    if (id.startsWith('fs:') && !ids.has(id.split(':')[1])) drop(id);
  }
  const pending: Promise<void>[] = [];
  for (const r of roots) {
    let st = state.fs.get(r.id);
    if (!st) state.fs.set(r.id, (st = { dirty: true, building: null, built: false, builtAt: 0, truncated: false }));
    if (st.built && Date.now() - st.builtAt > FS_RECHECK_MS) st.dirty = true;
    if (st.dirty && !st.building) {
      st.dirty = false;
      const s = st;
      s.building = buildRoot(r.id, r.path, r.name, s)
        .catch(() => {})
        .finally(() => {
          s.building = null;
          s.built = true;
          s.builtAt = Date.now();
        });
    }
    if (st.building && !st.built) pending.push(st.building);
  }
  return pending;
}

/** Called by the folder watcher when files change */
export function markFsDirty(rootId: string): void {
  const st = state.fs.get(rootId);
  if (st) st.dirty = true;
}

/**
 * Brings the index up to date. Notes are synced immediately; local folders build in the
 * background, and the first build is waited for briefly so early searches still find files.
 */
export async function ensureIndex({ includeFs = true, waitMs = 2500 } = {}): Promise<{ indexing: boolean }> {
  syncKb();
  if (!includeFs) return { indexing: false };
  const pending = syncFs();
  if (pending.length) await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, waitMs))]);
  return { indexing: [...state.fs.values()].some((s) => s.building) };
}

export function allDocs(includeFs = true): IndexedDoc[] {
  return [...state.docs.values()].filter((d) => includeFs || d.kind === 'kb');
}

export function getDoc(id: string): IndexedDoc | undefined {
  return state.docs.get(id);
}

/* ------------------------------------------------------------------ search */

export function makeSnippet(text: string, terms: string[], width = 220): Snippet {
  const lower = text.toLowerCase();
  const ts = [...new Set(terms.map((t) => t.toLowerCase()).filter((t) => t.length > 1))].sort((a, b) => b.length - a.length);
  let first = -1;
  for (const t of ts) {
    const i = lower.indexOf(t);
    if (i >= 0 && (first < 0 || i < first)) first = i;
  }
  let start = first < 0 ? 0 : Math.max(0, first - 70);
  if (start > 0) {
    const sp = text.lastIndexOf(' ', start);
    start = sp > start - 20 ? sp + 1 : start;
  }
  let end = Math.min(text.length, start + width);
  if (end < text.length) {
    const sp = text.indexOf(' ', end);
    end = sp > 0 && sp - end < 20 ? sp : end;
  }
  const prefix = start > 0 ? '…' : '';
  const body = text.slice(start, end).replace(/\s+/g, ' ');
  const out = `${prefix}${body}${end < text.length ? '…' : ''}`;
  const lo = out.toLowerCase();
  const ranges: [number, number][] = [];
  for (const t of ts) {
    for (let i = lo.indexOf(t); i >= 0; i = lo.indexOf(t, i + t.length)) {
      if (!ranges.some(([a, b]) => i < b && i + t.length > a)) ranges.push([i, i + t.length]);
    }
  }
  return { text: out, ranges: ranges.sort((a, b) => a[0] - b[0]) };
}

function toHit(doc: IndexedDoc, score: number, terms: string[]): SearchHitAll {
  return {
    id: doc.id,
    kind: doc.kind,
    title: doc.title,
    href: doc.href,
    slug: doc.slug,
    rootId: doc.rootId,
    rel: doc.rel,
    rootName: doc.rootName,
    category: doc.category,
    subcategory: doc.subcategory,
    tags: doc.tags,
    status: doc.status,
    updatedAt: doc.updatedAt,
    score,
    snippet: makeSnippet(doc.text, terms),
  };
}

export interface SearchOptions {
  includeFs?: boolean;
  limit?: number;
  filter?: (doc: IndexedDoc) => boolean;
}

export function searchIndex(query: string, { includeFs = true, limit = 50, filter }: SearchOptions = {}): SearchHitAll[] {
  const q = query.trim();
  if (!q) return [];
  const accept = (r: SearchResult) => {
    const d = state.docs.get(String(r.id));
    return !!d && (includeFs || d.kind === 'kb') && (!filter || filter(d));
  };
  const opts = {
    prefix: (t: string) => t.length >= 2,
    fuzzy: (t: string) => (t.length >= 5 ? 0.2 : false),
    boost: { title: 4, tags: 2.5, sr: 4, category: 1.5, subcategory: 1.5, product: 2, customer: 2 },
    filter: accept,
  };
  let results = state.mini.search(q, { ...opts, combineWith: 'AND' });
  if (!results.length) results = state.mini.search(q, { ...opts, combineWith: 'OR' });

  const phrase = q.toLowerCase();
  const words = phrase.split(/\s+/).filter(Boolean);
  return results
    .map((r) => {
      const doc = state.docs.get(String(r.id))!;
      // Exact phrase (e.g. a pasted error message) ranks above scattered words
      const exact = words.length > 1 && doc.text.toLowerCase().includes(phrase);
      return toHit(doc, r.score * (exact ? 2 : 1), exact ? [phrase, ...r.terms] : [...r.terms, ...words]);
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/* ------------------------------------------------------------------ links */

export function buildResolver(docs = allDocs()) {
  const byTitle = new Map<string, IndexedDoc>();
  const bySlug = new Map<string, IndexedDoc>();
  const byName = new Map<string, IndexedDoc[]>();
  for (const d of docs) {
    if (d.kind === 'kb') {
      if (!byTitle.has(normTarget(d.title))) byTitle.set(normTarget(d.title), d);
      bySlug.set(d.slug!, d);
    } else {
      const base = normTarget(path.posix.basename(d.rel!));
      byName.set(base, [...(byName.get(base) ?? []), d]);
    }
  }
  return (target: string, from?: IndexedDoc): IndexedDoc | undefined => {
    const t = normTarget(target);
    const kb = byTitle.get(t) ?? bySlug.get(t);
    if (kb) return kb;
    const files = byName.get(normTarget(path.posix.basename(t)));
    if (!files?.length) return undefined;
    return files.find((f) => f.rootId === from?.rootId) ?? files[0];
  };
}

function outLinks(doc: IndexedDoc, resolve: ReturnType<typeof buildResolver>): IndexedDoc[] {
  const out = new Map<string, IndexedDoc>();
  for (const l of doc.links) {
    const t = resolve(l, doc);
    if (t && t.id !== doc.id) out.set(t.id, t);
  }
  for (const s of doc.slugLinks) {
    const t = state.docs.get(`kb:${s}`);
    if (t && t.id !== doc.id) out.set(t.id, t);
  }
  return [...out.values()];
}

export interface LinkRef {
  id: string;
  kind: 'kb' | 'fs';
  title: string;
  href: string;
  snippet: Snippet;
  slug?: string;
}

export function backlinks(docId: string, includeFs = true): LinkRef[] {
  const target = state.docs.get(docId);
  if (!target) return [];
  const docs = allDocs(includeFs);
  const resolve = buildResolver(allDocs());
  return docs
    .filter((d) => d.id !== docId && outLinks(d, resolve).some((t) => t.id === docId))
    .map((d) => ({ id: d.id, kind: d.kind, title: d.title, href: d.href, slug: d.slug, snippet: makeSnippet(d.text, [target.title]) }));
}

export function unlinkedMentions(docId: string, includeFs = true): LinkRef[] {
  const target = state.docs.get(docId);
  if (!target || target.title.trim().length < 4 || target.title === 'Untitled') return [];
  const re = mentionRegex(target.title);
  const resolve = buildResolver(allDocs());
  return allDocs(includeFs)
    .filter((d) => d.id !== docId && re.test(d.text) && !outLinks(d, resolve).some((t) => t.id === docId))
    .map((d) => ({ id: d.id, kind: d.kind, title: d.title, href: d.href, slug: d.slug, snippet: makeSnippet(d.text, [target.title]) }))
    .slice(0, 30);
}

export interface GraphData {
  nodes: { id: string; title: string; href: string; kind: 'kb' | 'fs'; group: string; tags: string[]; status?: string }[];
  links: { source: string; target: string }[];
}

export function graphData(includeFs = true): GraphData {
  const docs = allDocs(includeFs);
  const resolve = buildResolver(allDocs());
  const links: GraphData['links'] = [];
  const keys = new Set<string>();
  const linked = new Set<string>();
  for (const d of docs) {
    for (const t of outLinks(d, resolve)) {
      if (!includeFs && t.kind === 'fs') continue;
      const k = [d.id, t.id].sort().join('|');
      if (keys.has(k)) continue;
      keys.add(k);
      links.push({ source: d.id, target: t.id });
      linked.add(d.id).add(t.id);
    }
  }
  // Local files only appear when they take part in links; every note appears
  const nodes = docs
    .filter((d) => d.kind === 'kb' || linked.has(d.id))
    .map((d) => ({ id: d.id, title: d.title, href: d.href, kind: d.kind, group: d.kind === 'kb' ? d.category ?? 'Uncategorized' : `Folder: ${d.rootName}`, tags: d.tags, status: d.status }));
  return { nodes, links };
}

/* ------------------------------------------------------------------ "seen this before?" */

export interface SimilarHit extends SearchHitAll {
  evidence: {
    kbs: string[];
    versions: string[];
    lines: { input: string; match: string; similarity: number }[];
  };
}

export function similarCases(input: string, { excludeId, includeFs = true, limit = 15, requireEvidence = false }: { excludeId?: string; includeFs?: boolean; limit?: number; requireEvidence?: boolean } = {}): SimilarHit[] {
  const sig = extractSignatures(input);
  // Full-text relevance as a weaker, supporting signal
  const query = [...sig.errors.map((e) => e.tokens.join(' ')), input.slice(0, 300)].join(' ').slice(0, 600);
  const bm = new Map<string, number>();
  if (query.trim()) {
    const res = state.mini.search(query, { combineWith: 'OR', fuzzy: false, prefix: false });
    const max = res[0]?.score ?? 1;
    for (const r of res.slice(0, 80)) bm.set(String(r.id), r.score / max);
  }

  const hits: SimilarHit[] = [];
  for (const d of allDocs(includeFs)) {
    if (d.id === excludeId) continue;
    const kbs = sig.kbs.filter((k) => d.sig.kbs.includes(k));
    const versions = sig.versions.filter((v) => d.sig.versions.includes(v));
    const lines: SimilarHit['evidence']['lines'] = [];
    let errScore = 0;
    for (const e of sig.errors) {
      let best = 0;
      let match = '';
      for (const de of d.sig.errors) {
        const sim = e.norm === de.norm ? 1 : overlap(e.tokens, de.tokens);
        if (sim > best) {
          best = sim;
          match = de.text;
        }
      }
      if (best >= 0.6) {
        lines.push({ input: e.text, match, similarity: Math.round(best * 100) / 100 });
        errScore += best === 1 ? 10 : 8 * best;
      }
    }
    const text = bm.get(d.id) ?? 0;
    const hasEvidence = kbs.length > 0 || lines.length > 0;
    if (requireEvidence && !hasEvidence) continue;
    const score = kbs.length * 12 + Math.min(errScore, 40) + Math.min(versions.length, 3) * 1.5 + text * 4;
    if (score < 3) continue;
    const terms = [...kbs, ...lines.slice(0, 2).flatMap((l) => l.match.split(/\s+/).slice(0, 4)), ...sig.errors.slice(0, 2).flatMap((e) => e.tokens.slice(0, 3))];
    hits.push({
      ...toHit(d, score, terms),
      snippet: lines[0] ? makeSnippet(d.text, [lines[0].match.slice(0, 60)]) : makeSnippet(d.text, terms),
      evidence: { kbs, versions, lines: lines.sort((a, b) => b.similarity - a.similarity).slice(0, 5) },
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
