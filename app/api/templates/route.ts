import { NextResponse } from 'next/server';
import { deleteTemplate, listTemplates, saveTemplate, type Template } from '@/lib/templates';
import { writeCheck } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ templates: listTemplates() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const t = (await request.json()) as Template;
  if (!String(t.name ?? '').trim()) return NextResponse.json({ error: 'Give the template a name' }, { status: 400 });
  return NextResponse.json({ template: saveTemplate({ ...t, tags: Array.isArray(t.tags) ? t.tags.map(String) : [] }) });
}

export async function DELETE(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const { id } = (await request.json()) as { id: string };
  deleteTemplate(String(id ?? ''));
  return NextResponse.json({ ok: true });
}
