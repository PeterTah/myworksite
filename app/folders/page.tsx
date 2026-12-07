import FolderWorkspaceLoader from '@/components/folder-mapping/FolderWorkspaceLoader';
import KBShell from '@/components/kb-shell';

export const metadata = {
  title: 'Local Folders',
};

// 3-pane workspace. The sidebar starts as a slim rail here so the panes keep their width.
export default function FoldersPage() {
  return (
    <KBShell showToc={false} workspace>
      <FolderWorkspaceLoader />
    </KBShell>
  );
}
