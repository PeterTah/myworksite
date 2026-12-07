import KBShell from '@/components/kb-shell';

// New note and edit pages keep the sidebar like the rest of the app
export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return <KBShell showToc={false}>{children}</KBShell>;
}
