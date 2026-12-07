import { NextResponse } from 'next/server';
import { fillFor, getTemplate } from '@/lib/templates';

export const dynamic = 'force-dynamic';

/** A template with its {{variables}} filled in: ?title= sets {{title}} */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const t = getTemplate((await params).id);
  if (!t) return NextResponse.json({ error: 'Template not found' }, { status: 404 });
  const title = new URL(request.url).searchParams.get('title') ?? '';
  return NextResponse.json({ ...fillFor(t, title), templateName: t.name });
}
