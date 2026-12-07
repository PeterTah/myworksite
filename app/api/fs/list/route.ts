import { NextResponse } from 'next/server';
import { listDir } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, guard } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** Direct children of one folder: ?root=<id>&path=<rel>. The tree loads folders lazily with this. */
export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  const url = new URL(request.url);
  try {
    const listing = await listDir(url.searchParams.get('root') ?? '', url.searchParams.get('path') ?? '');
    return NextResponse.json(listing, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return errorResponse(e);
  }
}
