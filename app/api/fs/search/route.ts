import { NextResponse } from 'next/server';
import { search } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, guard } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** Name search across every mapped folder, served from an in-memory index: ?q=<text> */
export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  try {
    const q = new URL(request.url).searchParams.get('q') ?? '';
    return NextResponse.json(await search(q.slice(0, 200)));
  } catch (e) {
    return errorResponse(e);
  }
}
