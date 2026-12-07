'use client';

import { useRouter } from 'next/navigation';
import HistoryPanel from '@/components/history-panel';

export default function NoteHistory({ slug }: { slug: string }) {
  const router = useRouter();
  return <HistoryPanel docKey={`kb:${slug}`} onRestored={() => router.refresh()} />;
}
