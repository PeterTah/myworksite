import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { readBanner, saveBanner } from '@/lib/banner';
import { writeCheck } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(readBanner(), { headers: { 'Cache-Control': 'no-store' } });
}

/** Saves the banner settings (send the whole configuration) */
export async function POST(request: Request) {
  const blocked = writeCheck(request);
  if (blocked) return blocked;
  const banner = saveBanner(await request.json().catch(() => ({})));
  revalidatePath('/', 'layout');
  return NextResponse.json(banner);
}
