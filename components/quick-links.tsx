'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { openDailyNoteAction } from '@/app/actions';

export const TOOL_LINKS: { href: string; label: string; icon: string }[] = [
  { href: '/views?view=open-cases', label: 'Open cases', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { href: '/similar', label: 'Find a similar case (paste an error)', icon: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35M11 8v3M11 14h.01' },
  { href: '/meetings/new', label: 'Record a meeting', icon: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3' },
  { href: '/views', label: 'Views: filter notes', icon: 'M3 4h18M6 9h12M9 14h6M11 19h2' },
  { href: '/tags', label: 'Tags', icon: 'M20.59 13.41 13.42 20.6a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01' },
  { href: '/graph', label: 'Graph of linked notes', icon: 'M5 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M19 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 19m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 5h10M6 7l5 10M18 7l-5 10' },
  { href: '/folders', label: 'Local folders', icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  { href: '/trash', label: 'Trash', icon: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' },
];

export const TODAY_ICON = 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z';

export function ToolIcon({ d, className = 'h-4 w-4' }: { d: string; className?: string }) {
  return (
    <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function useOpenToday() {
  const router = useRouter();
  return async () => {
    const { slug, created } = await openDailyNoteAction();
    router.push(created ? `/notes/${slug}/edit` : `/kb/${slug}`);
  };
}

/** Shortcuts to the cross-cutting pages: one row of icons at the top of the sidebar */
export default function QuickLinks() {
  const pathname = usePathname();
  const today = useOpenToday();
  const btn = 'flex h-8 flex-1 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800';

  return (
    <div className="mb-5 space-y-2">
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent('kb-open-palette', { detail: 'goto' }))}
        className="flex w-full items-center gap-2 rounded-lg border border-gray-200 px-2.5 py-1.5 text-left text-xs text-gray-500 hover:border-blue-400 dark:border-gray-700"
      >
        <ToolIcon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" className="h-3.5 w-3.5" />
        <span className="flex-1">Jump to…</span>
        <kbd className="rounded border border-gray-300 px-1 text-[10px] dark:border-gray-600">Ctrl P</kbd>
      </button>
      <nav aria-label="Tools" className="flex items-center gap-0.5">
        <button type="button" onClick={() => void today()} className={btn} title="Today's daily note (Alt+D)" aria-label="Today's daily note">
          <ToolIcon d={TODAY_ICON} />
        </button>
        {TOOL_LINKS.map((l) => {
          const active = !l.href.includes('?') && pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              title={l.label}
              aria-label={l.label}
              aria-current={active ? 'page' : undefined}
              className={`${btn} ${active ? 'bg-blue-50 text-blue-600 dark:bg-blue-950' : ''}`}
            >
              <ToolIcon d={l.icon} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
