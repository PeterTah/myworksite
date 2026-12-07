import KBShell from '@/components/kb-shell';
import SimilarClient from './similar-client';

export const metadata = { title: 'Find a similar case' };

export default function SimilarPage() {
  return (
    <KBShell showToc={false}>
      <SimilarClient />
    </KBShell>
  );
}
