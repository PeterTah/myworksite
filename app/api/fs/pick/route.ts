import { NextResponse } from 'next/server';
import { pickFolder } from '@/lib/folder-mapping/native-picker';
import { guard } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** Opens the OS folder picker and returns { path } (null when cancelled). Does not map it. */
export async function POST(request: Request) {
  const blocked = guard(request, { write: true });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ path: await pickFolder() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 501 });
  }
}
