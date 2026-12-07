import { NextResponse } from 'next/server';
import { ensureIndex, similarCases } from '@/lib/search/engine';
import { extractSignatures } from '@/lib/search/signatures';
import { isLocalRequest, writeCheck } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** "Seen this before?": { text, files? } → past notes and files matching the errors, KB numbers and versions in the text */
export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => ({}))) as { text?: string; files?: boolean };
  const text = String(body.text ?? '').slice(0, 200_000);
  if (!text.trim()) return NextResponse.json({ hits: [], signatures: { kbs: [], versions: [], errors: [] } });
  const includeFs = body.files !== false && isLocalRequest(request);
  const { indexing } = await ensureIndex({ includeFs });
  const sig = extractSignatures(text);
  return NextResponse.json({
    hits: similarCases(text, { includeFs }),
    signatures: { kbs: sig.kbs, versions: sig.versions, errors: sig.errors.map((e) => e.text) },
    indexing,
  });
}
