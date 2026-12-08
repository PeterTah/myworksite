// Filter definitions for the Views page. Safe to import on the server and in the browser.

export interface ViewQuery {
  /** Full-text query */
  q?: string;
  category?: string;
  subcategory?: string;
  /** Every listed tag must be present */
  tags?: string[];
  /** Only notes without tags */
  untagged?: boolean;
  /** Case status: any of these */
  status?: string[];
  product?: string;
  customer?: string;
  version?: string;
  /** Edited in the last N days */
  updatedWithinDays?: number;
  /** Also search Markdown/text files in mapped local folders */
  includeFiles?: boolean;
  sort?: 'updated' | 'title' | 'relevance';
}

export interface SavedView {
  id: string;
  name: string;
  query: ViewQuery;
  builtin?: boolean;
}

export const BUILTIN_VIEWS: SavedView[] = [
  { id: 'open-cases', name: 'Open cases', builtin: true, query: { status: ['new', 'investigating', 'waiting-customer', 'waiting-engineering', 'monitoring'], sort: 'updated' } },
  { id: 'waiting', name: 'Waiting on customer', builtin: true, query: { status: ['waiting-customer'], sort: 'updated' } },
  { id: 'resolved-30', name: 'Resolved in the last 30 days', builtin: true, query: { status: ['resolved', 'closed'], updatedWithinDays: 30, sort: 'updated' } },
  { id: 'recent', name: 'Edited this week', builtin: true, query: { updatedWithinDays: 7, sort: 'updated' } },
  { id: 'untagged', name: 'Untagged notes', builtin: true, query: { untagged: true, sort: 'title' } },
];

export function queryToParams(q: ViewQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (q.q) p.set('q', q.q);
  if (q.category) p.set('category', q.category);
  if (q.subcategory) p.set('subcategory', q.subcategory);
  if (q.tags?.length) p.set('tags', q.tags.join(','));
  if (q.untagged) p.set('untagged', '1');
  if (q.status?.length) p.set('status', q.status.join(','));
  if (q.product) p.set('product', q.product);
  if (q.customer) p.set('customer', q.customer);
  if (q.version) p.set('version', q.version);
  if (q.updatedWithinDays) p.set('days', String(q.updatedWithinDays));
  if (q.includeFiles) p.set('files', '1');
  if (q.sort) p.set('sort', q.sort);
  return p;
}

export function paramsToQuery(p: URLSearchParams | Record<string, string | undefined>): ViewQuery {
  const get = (k: string) => (p instanceof URLSearchParams ? p.get(k) : p[k]) ?? undefined;
  const list = (k: string) => get(k)?.split(',').map((s) => s.trim()).filter(Boolean);
  const days = Number(get('days'));
  const sort = get('sort');
  return {
    q: get('q') || undefined,
    category: get('category') || undefined,
    subcategory: get('subcategory') || undefined,
    tags: list('tags'),
    untagged: get('untagged') === '1' || undefined,
    status: list('status'),
    product: get('product') || undefined,
    customer: get('customer') || undefined,
    version: get('version') || undefined,
    updatedWithinDays: Number.isFinite(days) && days > 0 ? days : undefined,
    includeFiles: get('files') === '1' || undefined,
    sort: sort === 'title' || sort === 'relevance' || sort === 'updated' ? sort : undefined,
  };
}
