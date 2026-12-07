import { NextResponse } from 'next/server';
import { getAllTags, getNotesByCategory } from '@/lib/notes';
import { allDocs, ensureIndex, makeSnippet, searchIndex, type SearchHitAll } from '@/lib/search/engine';
import { isLocalRequest } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/**
 * Full-text search over note titles, bodies, tags and case fields, plus Markdown/text files
 * in mapped local folders (those only for requests from this computer).
 *   ?query=  (or ?q=)  &category=  &tags=a,b  &limit=
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('query') ?? searchParams.get('q') ?? '').trim();
  const category = searchParams.get('category') || undefined;
  const tags = searchParams.get('tags')?.split(',').filter(Boolean) ?? [];
  const limit = Math.min(Number(searchParams.get('limit')) || 30, 200);
  const includeFs = isLocalRequest(request) && searchParams.get('files') !== '0' && !category && !tags.length;

  try {
    const [categories, allTags] = await Promise.all([getNotesByCategory(), getAllTags()]);
    const { indexing } = await ensureIndex({ includeFs });
    const filter = (d: { kind: string; category?: string; tags: string[] }) =>
      d.kind === 'fs' || ((!category || d.category === category) && tags.every((t) => d.tags.includes(t)));

    let results: SearchHitAll[];
    if (query) results = searchIndex(query, { includeFs, limit, filter });
    else if (category || tags.length) {
      // Filters only: list matching notes
      results = allDocs(false)
        .filter(filter)
        .slice(0, limit)
        .map((d): SearchHitAll => ({ id: d.id, kind: d.kind, title: d.title, href: d.href, slug: d.slug, category: d.category, subcategory: d.subcategory, tags: d.tags, status: d.status, updatedAt: d.updatedAt, score: 0, snippet: makeSnippet(d.text, []) }));
    } else results = [];

    return NextResponse.json({ results, indexing, categories: categories.map((c) => c.category), tags: allTags });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
