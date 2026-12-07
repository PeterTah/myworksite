import KBShell from '@/components/kb-shell';
import TemplateManager from './template-manager';

export const metadata = { title: 'Templates' };

export default function TemplatesPage() {
  return (
    <KBShell showToc={false}>
      <TemplateManager />
    </KBShell>
  );
}
