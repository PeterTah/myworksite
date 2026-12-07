'use client';

import dynamic from 'next/dynamic';

// The workspace reads localStorage and the DOM on first render, so it is rendered in the browser only
const FolderWorkspace = dynamic(() => import('./FolderWorkspace'), {
  ssr: false,
  loading: () => <div className="fm fm-shell h-[calc(100vh-7rem)] animate-pulse rounded-xl" />,
});

export default function FolderWorkspaceLoader() {
  return <FolderWorkspace />;
}
