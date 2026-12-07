import { NextResponse } from 'next/server';
import { allDocs, buildResolver, ensureIndex, getDoc } from '@/lib/search/engine';
import { isLocalRequest } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** Where a [[link]] points: ?target=Title&from=<doc id> → { href, kind, title } */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const target = url.searchParams.get('target') ?? '';
  const includeFs = isLocalRequest(request);
  await ensureIndex({ includeFs, waitMs: 1500 });
  const from = getDoc(url.searchParams.get('from') ?? '');
  const hit = buildResolver(allDocs(includeFs))(target, from);
  if (!hit) return NextResponse.json({ href: `/notes/new?title=${encodeURIComponent(target)}`, missing: true });
  return NextResponse.json({ href: hit.href, kind: hit.kind, title: hit.title, rootId: hit.rootId, rel: hit.rel });
}
