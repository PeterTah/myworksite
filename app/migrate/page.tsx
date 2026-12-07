import KBShell from '@/components/kb-shell';
import MigrateClient from './migrate-client';

export const metadata = { title: 'Convert notes to Markdown' };

export default function MigratePage() {
  return (
    <KBShell showToc={false}>
      <MigrateClient />
    </KBShell>
  );
}
