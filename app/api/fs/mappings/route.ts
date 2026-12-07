import { NextResponse } from 'next/server';
import { addRoot, listRoots, removeRoot, renameRootLabel, warmIndex } from '@/lib/folder-mapping/FolderMappingService';
import { syncWatchers } from '@/lib/folder-mapping/FileWatcher';
import { errorResponse, guard } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  return NextResponse.json({ roots: listRoots() });
}

/** Map a folder: { path } */
export async function POST(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    const { path } = (await request.json()) as { path?: string };
    const root = await addRoot(String(path ?? ''));
    syncWatchers();
    warmIndex(root.id); // start the recursive scan right away
    return NextResponse.json({ root, roots: listRoots() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Rename a mapping's label: { id, name } */
export async function PATCH(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    const { id, name } = (await request.json()) as { id: string; name: string };
    renameRootLabel(id, String(name ?? ''));
    return NextResponse.json({ roots: listRoots() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Unmap a folder (files on disk are untouched): { id } */
export async function DELETE(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    const { id } = (await request.json()) as { id: string };
    removeRoot(id);
    syncWatchers();
    return NextResponse.json({ roots: listRoots() });
  } catch (e) {
    return errorResponse(e);
  }
}
