import KBShell from '@/components/kb-shell';
import GraphClient from './graph-client';

export const metadata = { title: 'Graph' };

export default function GraphPage() {
  return (
    <KBShell showToc={false} workspace>
      <GraphClient />
    </KBShell>
  );
}
