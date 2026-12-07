import { NextResponse } from 'next/server';
import { deleteView, listViews, saveView } from '@/lib/views';
import { writeCheck } from '@/lib/folder-mapping/guard';
import type { ViewQuery } from '@/lib/view-query';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ views: listViews() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const { name, query, id } = (await request.json()) as { name: string; query: ViewQuery; id?: string };
  return NextResponse.json({ view: saveView(String(name ?? ''), query ?? {}, id) });
}

export async function DELETE(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const { id } = (await request.json()) as { id: string };
  deleteView(String(id ?? ''));
  return NextResponse.json({ ok: true });
}
