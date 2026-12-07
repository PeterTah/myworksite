import { NextResponse } from 'next/server';
import { ensureIndex, graphData } from '@/lib/search/engine';
import { isLocalRequest } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const includeFs = isLocalRequest(request) && new URL(request.url).searchParams.get('files') === '1';
  const { indexing } = await ensureIndex({ includeFs });
  return NextResponse.json({ ...graphData(includeFs), indexing });
}
