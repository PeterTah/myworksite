import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { listVersions, readVersion, snapshot } from '@/lib/history';
import { readNoteRaw, restoreNoteRaw } from '@/lib/notes';
import { readText, writeText } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, isLocalRequest, writeCheck } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

type Parsed = { kind: 'kb'; slug: string } | { kind: 'fs'; rootId: string; rel: string };

function parseKey(key: string): Parsed | null {
  const kb = key.match(/^kb:([\w-]+)$/);
  if (kb) return { kind: 'kb', slug: kb[1] };
  const fs = key.match(/^fs:([^:]+):(.+)$/);
  return fs ? { kind: 'fs', rootId: fs[1], rel: fs[2] } : null;
}

const forbidden = () => NextResponse.json({ error: 'Local file history is only available from this computer' }, { status: 403 });

async function current(p: Parsed): Promise<string | null> {
  if (p.kind === 'kb') return readNoteRaw(p.slug);
  return (await readText(p.rootId, p.rel).catch(() => null))?.content ?? null;
}

/** ?key=  → versions and the current text;  ?key=&id=  → one version's text */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get('key') ?? '';
  const p = parseKey(key);
  if (!p) return NextResponse.json({ error: 'Invalid key' }, { status: 400 });
  if (p.kind === 'fs' && !isLocalRequest(request)) return forbidden();
  const id = url.searchParams.get('id');
  if (id) {
    const content = readVersion(key, id);
    return content === null ? NextResponse.json({ error: 'Version not found' }, { status: 404 }) : NextResponse.json({ content });
  }
  return NextResponse.json({ versions: listVersions(key), current: await current(p) }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { key, id } → restores that version (the current text is kept as a version first) */
export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  try {
    const { key, id } = (await request.json()) as { key: string; id: string };
    const p = parseKey(key ?? '');
    if (!p) return NextResponse.json({ error: 'Invalid key' }, { status: 400 });
    if (p.kind === 'fs' && !isLocalRequest(request)) return forbidden();
    const content = readVersion(key, id);
    if (content === null) return NextResponse.json({ error: 'Version not found' }, { status: 404 });

    if (p.kind === 'kb') {
      restoreNoteRaw(p.slug, content);
      revalidatePath('/', 'layout');
    } else {
      const now = await current(p);
      if (now !== null) snapshot(key, p.rel.split('/').pop()!, now);
      await writeText(p.rootId, p.rel, content);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
