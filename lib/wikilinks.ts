// [[Wiki links]] between notes. Safe to import on the server and in the browser.
//
//   [[Note title]]            links to the note with that title (or slug, or local file name)
//   [[Note title|shown text]] same, with different link text

export const WIKILINK_RE = /\[\[([^[\]\n|]+?)(?:\|([^[\]\n]+?))?\]\]/g;

export interface WikiLink {
  target: string;
  alias?: string;
}

/** Comparable form of a link target or title: case, extension and spacing don't matter */
export function normTarget(t: string): string {
  return t.trim().toLowerCase().replace(/\.(md|markdown|txt)$/i, '').replace(/\s+/g, ' ');
}

export function parseWikiLinks(text: string): WikiLink[] {
  return [...text.matchAll(WIKILINK_RE)].map((m) => ({ target: m[1].trim(), alias: m[2]?.trim() }));
}

export function replaceWikiLinks(text: string, fn: (link: WikiLink, raw: string) => string): string {
  return text.replace(WIKILINK_RE, (raw, target: string, alias?: string) => fn({ target: target.trim(), alias: alias?.trim() }, raw));
}

/** Rewrites links to `oldTitle` so they point at `newTitle`, keeping any alias */
export function renameWikiLinks(text: string, oldTitle: string, newTitle: string): string {
  const old = normTarget(oldTitle);
  return replaceWikiLinks(text, (l, raw) => (normTarget(l.target) === old ? `[[${newTitle}${l.alias ? `|${l.alias}` : ''}]]` : raw));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex matching `title` as whole words, case-insensitive */
export function mentionRegex(title: string): RegExp {
  return new RegExp(`(^|[^\\w[])(${escapeRe(title.trim()).replace(/\s+/g, '\\s+')})(?![\\w\\]])`, 'i');
}
