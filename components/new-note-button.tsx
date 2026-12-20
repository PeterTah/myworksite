'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { TODAY_ICON, ToolIcon, useOpenToday } from '@/components/quick-links';

const ITEMS = [
  { href: '/notes/new?template=sr-case-notes&category=Service%20Request', label: 'New SR case', icon: 'M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 3h6v3H9zM9 13l2 2 4-4' },
  { href: '/meetings/new', label: 'Record a meeting', icon: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3' },
];

/** "New note" with a small menu for the other things you can start */
export default function NewNoteButton() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const today = useOpenToday();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !wrapRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700';

  return (
    <div ref={wrapRef} className="relative flex h-[30px] text-sm font-semibold text-white">
      <Link href="/notes/new" title="New note (Alt+N)" className="inline-flex items-center gap-2 rounded-l-lg bg-blue-600 pl-3 pr-2.5 hover:bg-blue-700">
        <ToolIcon d="M12 5v14M5 12h14" className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">New note</span>
        <span className="sm:hidden">New</span>
      </Link>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More ways to start a note"
        className="ml-px inline-flex w-8 items-center justify-center rounded-r-lg bg-blue-600 hover:bg-blue-700"
      >
        <ToolIcon d="m6 9 6 6 6-6" className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-gray-200 bg-white p-1 font-normal text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-white">
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); void today(); }}>
            <ToolIcon d={TODAY_ICON} /> Today&apos;s note
          </button>
          {ITEMS.map((i) => (
            <Link key={i.href} role="menuitem" href={i.href} className={item} onClick={() => setOpen(false)}>
              <ToolIcon d={i.icon} /> {i.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
