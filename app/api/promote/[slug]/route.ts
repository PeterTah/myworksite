import { NextResponse } from 'next/server';
import { getNoteBySlug } from '@/lib/notes';
import { promoteToRunbook } from '@/lib/promote';

export const dynamic = 'force-dynamic';

/** A runbook draft built from a case note (nothing is saved until the user creates it) */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const note = await getNoteBySlug((await params).slug);
  if (!note) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
  return NextResponse.json(await promoteToRunbook(note));
}
