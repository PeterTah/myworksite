'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import KBSidebar from '@/components/kb-sidebar';
import type { MeetingsMenu as MeetingsMenuData } from '@/lib/meetings';
import type { SrMenu as SrMenuData } from '@/lib/srs';
import type { CategoryNode } from '@/lib/categories';

/** On phones the sidebar is hidden; this button slides it in as a drawer */
export default function MobileNav({ tree, sections, meetings, srs }: { tree: CategoryNode[]; sections: string[]; meetings?: MeetingsMenuData; srs?: SrMenuData }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close after navigating
  useEffect(() => {
    Promise.resolve().then(() => setOpen(false));
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="-ml-1 rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800 md:hidden"
        aria-label="Open navigation"
        aria-expanded={open}
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-[90] md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[85vw] max-w-xs overflow-y-auto bg-gray-100 p-3 shadow-xl dark:bg-gray-900">
            <button type="button" onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Close navigation">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            <div className="pt-3">
              <KBSidebar tree={tree} sections={sections} meetings={meetings} srs={srs} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
