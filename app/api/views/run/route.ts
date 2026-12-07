import { NextResponse } from 'next/server';
import { runQuery } from '@/lib/views';
import { paramsToQuery } from '@/lib/view-query';
import { isLocalRequest } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const query = paramsToQuery(new URL(request.url).searchParams);
  return NextResponse.json(await runQuery(query, { allowFiles: isLocalRequest(request) }), { headers: { 'Cache-Control': 'no-store' } });
}
