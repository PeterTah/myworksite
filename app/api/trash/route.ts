import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { deleteForever, emptyTrash, getTrashItem, listTrash, restoreTo, RETENTION_DAYS } from '@/lib/trash';
import { noteFilePath } from '@/lib/notes';
import { resolveSafe } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, isLocalRequest, writeCheck } from '@/lib/folder-mapping/guard';
import { publish } from '@/lib/live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const local = isLocalRequest(request);
  // Local file names are only shown to this computer
  const items = listTrash().filter((i) => local || i.kind === 'kb');
  return NextResponse.json({ items, retentionDays: RETENTION_DAYS }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { action: 'restore' | 'delete', id } or { action: 'empty' } */
export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const local = isLocalRequest(request);
  try {
    const body = (await request.json()) as { action: string; id?: string };
    if (body.action === 'empty') {
      await emptyTrash(local ? undefined : listTrash().filter((i) => i.kind === 'kb').map((i) => i.id));
      return NextResponse.json({ ok: true });
    }
    const item = getTrashItem(body.id ?? '');
    if (!item) return NextResponse.json({ error: 'Not in the trash any more' }, { status: 404 });
    if (item.kind === 'fs' && !local) return NextResponse.json({ error: 'Local files can only be restored from this computer' }, { status: 403 });

    if (body.action === 'delete') {
      await deleteForever(item.id);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'restore') {
      const target = item.kind === 'kb' ? noteFilePath(item.origin) : (await resolveSafe(item.rootId!, item.origin)).abs;
      await restoreTo(item, target);
      if (item.kind === 'kb') publish({ type: 'note', slug: item.origin, action: 'created', at: Date.now() });
      revalidatePath('/', 'layout');
      const href =
        item.kind === 'kb' ? `/kb/${item.origin}` : `/folders?root=${encodeURIComponent(item.rootId!)}&path=${encodeURIComponent(item.origin)}`;
      return NextResponse.json({ ok: true, href });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return errorResponse(e);
  }
}
