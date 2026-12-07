import KBShell from '@/components/kb-shell';
import TrashList from './trash-list';

export const metadata = { title: 'Trash' };

export default function TrashPage() {
  return (
    <KBShell showToc={false}>
      <TrashList />
    </KBShell>
  );
}
