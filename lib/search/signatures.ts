// "Seen this before?": pulls the identifying parts out of a log, error or case note so
// recurring problems can be matched even when hostnames, IDs and timestamps differ.

export interface Signatures {
  /** Vendor KB article numbers (Broadcom/VMware, Dell, Microsoft, Red Hat...) */
  kbs: string[];
  /** Product versions and build numbers */
  versions: string[];
  /** Error-like lines, normalised (variable parts replaced by placeholders) */
  errors: { norm: string; text: string; tokens: string[] }[];
}

const KB_PATTERNS = [
  /knowledge\.broadcom\.com\/[^\s"'<>)]*?\/(\d{5,7})/gi,
  /kb\.vmware\.com\/(?:s\/article|kb)\/(\d{5,8})/gi,
  /dell\.com\/support\/kbdoc\/[a-z-]+\/(\d{6})/gi,
  /access\.redhat\.com\/(?:solutions|articles)\/(\d{4,8})/gi,
  /support\.microsoft\.com\/[^\s"'<>)]*?kb(\d{6,7})/gi,
  /\bKB\s*#?\s*:?\s*(\d{4,8})\b/gi,
  /\barticle\s+(?:id\s*)?#?\s*(\d{5,7})\b/gi,
];

const VERSION_RE = /\b(?:v)?(\d{1,2}\.\d{1,2}(?:\.\d{1,4}){0,3}(?:[ .-]?(?:u\d+[a-z]?|update\s?\d+[a-z]?|p\d{2}|ep\d+))?)\b/gi;
const BUILD_RE = /\bbuild[\s:#-]*(\d{6,9})\b/gi;

const ERROR_WORDS =
  /\b(error|errors|fail(?:ed|s|ure|ing)?|exception|unable|cannot|can't|could not|couldn't|timed?\s?out|time-?out|denied|refused|not found|invalid|mismatch|stuck|unreachable|unavailable|critical|fault|panic|crash(?:ed)?|corrupt(?:ed)?|incompatible|unsupported|partition(?:ed)?|degraded|expired|untrusted|reject(?:ed)?)\b/i;

const STOP = new Set('the a an and or of to in on at for is are was were be been this that with from by as it its into not no'.split(' '));

/** Replaces values that change between occurrences of the same problem */
export function normaliseLine(line: string): string {
  return line
    .toLowerCase()
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, '<id>')
    .replace(/\b\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})?\b/g, '<time>')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '<time>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '<ip>')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '<email>')
    .replace(/\b(?:[a-z0-9-]+\.){2,}[a-z]{2,}\b/g, '<host>')
    .replace(/\b0x[0-9a-f]+\b|\b[0-9a-f]{12,}\b/g, '<hex>')
    .replace(/\b\d+\b/g, '<n>')
    .replace(/[^\w<>\s'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokens(norm: string): string[] {
  return [...new Set(norm.split(' ').filter((t) => t.length > 1 && !STOP.has(t) && !t.startsWith('<')))];
}

export function extractSignatures(text: string): Signatures {
  const kbs = new Set<string>();
  for (const re of KB_PATTERNS) for (const m of text.matchAll(re)) kbs.add(m[1]);

  const versions = new Set<string>();
  for (const m of text.matchAll(VERSION_RE)) {
    const v = m[1].toLowerCase().replace(/\s+/g, '');
    // Skip plain decimals like "1.5" and anything that looks like an IP
    if ((v.match(/\./g)?.length ?? 0) >= 2 || /u\d|update|p\d\d|ep\d/.test(v)) {
      if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(v)) versions.add(v);
    }
  }
  for (const m of text.matchAll(BUILD_RE)) versions.add(`build ${m[1]}`);

  const errors: Signatures['errors'] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n|(?<=[.!?])\s+(?=[A-Z])/)) {
    const line = raw.trim();
    if (line.length < 12 || line.length > 400 || !ERROR_WORDS.test(line)) continue;
    const norm = normaliseLine(line);
    const toks = tokens(norm);
    if (toks.length < 2 || seen.has(norm)) continue;
    seen.add(norm);
    errors.push({ norm, text: line, tokens: toks });
    if (errors.length >= 60) break;
  }
  return { kbs: [...kbs], versions: [...versions], errors };
}

/** Share of the smaller token set found in the other (1 = one line contains the other) */
export function overlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  const hits = a.filter((t) => sb.has(t)).length;
  return hits / Math.min(a.length, b.length) - (Math.abs(a.length - b.length) > 12 ? 0.15 : 0);
}
