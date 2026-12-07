import { Suspense } from 'react';
import KBShell from '@/components/kb-shell';
import ViewsClient from './views-client';

export const metadata = { title: 'Views' };

export default function ViewsPage() {
  return (
    <KBShell showToc={false}>
      <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
        <ViewsClient />
      </Suspense>
    </KBShell>
  );
}
