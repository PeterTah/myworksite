import { NextResponse } from 'next/server';
import { readBytes, readText, writeText } from '@/lib/folder-mapping/FolderMappingService';
import { errorResponse, guard } from '@/lib/folder-mapping/guard';
import { mimeOf, kindOf } from '@/lib/folder-mapping/file-types';
import { afterKbChange } from '@/lib/folder-mapping/builtin-server';

export const dynamic = 'force-dynamic';

/**
 * ?root&path               raw bytes (images and PDFs shown inline)
 * ?root&path&format=text   { content, mtime, size } for text, Markdown, HTML and code
 * ?root&path&format=html   DOCX converted to HTML
 */
export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  const url = new URL(request.url);
  const root = url.searchParams.get('root') ?? '';
  const rel = url.searchParams.get('path') ?? '';
  const format = url.searchParams.get('format');

  try {
    if (format === 'text') {
      return NextResponse.json(await readText(root, rel), { headers: { 'Cache-Control': 'no-store' } });
    }

    if (format === 'html') {
      if (kindOf(rel) !== 'docx') return NextResponse.json({ error: 'Only DOCX files can be converted' }, { status: 400 });
      const { data, mtime } = await readBytes(root, rel);
      const mammoth = await import('mammoth');
      const result = await mammoth.convertToHtml({ buffer: data });
      return NextResponse.json({ html: result.value, mtime }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const { data } = await readBytes(root, rel);
    const type = mimeOf(rel);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': type,
        // Unknown types download instead of rendering, so local HTML or SVG never runs as this site
        'Content-Disposition': type === 'application/octet-stream' ? 'attachment' : 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Save a text file: { root, path, content, expectedMtime? } returns { mtime }, or 409 if it changed on disk */
export async function PUT(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as { root: string; path: string; content: string; expectedMtime?: number };
    if (typeof body.content !== 'string') return NextResponse.json({ error: 'Missing content' }, { status: 400 });
    const result = await writeText(body.root, body.path, body.content, body.expectedMtime);
    await afterKbChange(body.root, [body.path]);
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
