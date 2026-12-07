import { NextResponse } from 'next/server';
import { getAllNotes } from '@/lib/notes';
import { listTemplates } from '@/lib/templates';
import { listViews } from '@/lib/views';

export const dynamic = 'force-dynamic';

/** Everything the command palette and [[link]] autocomplete need, in one small request */
export async function GET() {
  const notes = (await getAllNotes())
    .map((n) => ({ slug: n.slug, title: n.title, category: n.category, subcategory: n.subcategory, status: n.status, updatedAt: n.updatedAt }))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  const templates = listTemplates().map((t) => ({ id: t.id, name: t.name, description: t.description }));
  const views = listViews().map((v) => ({ id: v.id, name: v.name }));
  return NextResponse.json({ notes, templates, views }, { headers: { 'Cache-Control': 'no-store' } });
}
