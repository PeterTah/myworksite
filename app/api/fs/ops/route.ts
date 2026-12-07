import { NextResponse } from 'next/server';
import { createEntry, deleteEntries, renameEntry, saveImage } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, guard } from '@/lib/folder-mapping/guard';
import { afterKbChange } from '@/lib/folder-mapping/builtin-server';

export const dynamic = 'force-dynamic';

type Op =
  | { op: 'create'; root: string; dir: string; name: string; isDir: boolean }
  | { op: 'rename'; root: string; path: string; name: string }
  | { op: 'delete'; root: string; paths: string[] }
  | { op: 'image'; root: string; dir: string; name: string; data: string };

/** File operations from the context menu, plus saving images added to a note. */
export async function POST(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as Op;
    // Changes inside the Knowledge Base folder show up in the KB pages right away
    if (body.op === 'delete') await afterKbChange(body.root, body.paths ?? [], 'deleted').catch(() => {});
    else if (body.op === 'rename') await afterKbChange(body.root, [body.path], 'deleted').catch(() => {});
    else if (body.op === 'create') await afterKbChange(body.root).catch(() => {});
    switch (body.op) {
      case 'create':
        return NextResponse.json({ path: await createEntry(body.root, body.dir ?? '', body.name, !!body.isDir) });
      case 'rename':
        return NextResponse.json({ path: await renameEntry(body.root, body.path, body.name) });
      case 'delete':
        await deleteEntries(body.root, Array.isArray(body.paths) ? body.paths : []);
        return NextResponse.json({ ok: true });
      case 'image':
        if (typeof body.data !== 'string') return NextResponse.json({ error: 'Missing image data' }, { status: 400 });
        return NextResponse.json({ path: await saveImage(body.root, body.dir ?? '', String(body.name ?? 'image.png'), body.data) });
      default:
        return NextResponse.json({ error: 'Unknown operation' }, { status: 400 });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
