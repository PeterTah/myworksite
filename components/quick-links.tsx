'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { openDailyNoteAction } from '@/app/actions';

export const TOOL_LINKS: { href: string; label: string; short: string; icon: string }[] = [
  { href: '/views?view=open-cases', label: 'Open cases', short: 'Open cases', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { href: '/similar', label: 'Find a similar case (paste an error)', short: 'Similar cases', icon: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35M8 11l2 2 4-4' },
  { href: '/meetings/new', label: 'Record a meeting', short: 'Record', icon: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3' },
  { href: '/views', label: 'Views: filter notes', short: 'Filters', icon: 'M3 4h18l-7 8.5V19l-4 2v-8.5z' },
  { href: '/tags', label: 'Tags', short: 'Tags', icon: 'M20.59 13.41 13.42 20.6a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01' },
  { href: '/graph', label: 'Graph of linked notes', short: 'Graph', icon: 'M5 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M19 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 19m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 5h10M6 7l5 10M18 7l-5 10' },
  { href: '/folders', label: 'Local folders', short: 'Folders', icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  { href: '/trash', label: 'Trash', short: 'Trash', icon: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' },
];

export const HOME_ICON = 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z';
export const TODAY_ICON = 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01';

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

/** Shortcuts to the cross-cutting pages: a two-column grid at the top of the sidebar */
export default function QuickLinks() {
  const pathname = usePathname();
  const today = useOpenToday();
  const item = 'side-row flex h-[33px] min-w-0 items-center gap-2 px-2 text-[13px]';

  return (
    <nav aria-label="Navigate" className="mb-6">
      <h2 className="eyebrow mb-4 px-2">Navigate</h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-0.5 gap-y-px">
        <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} className={`${item} ${pathname === '/' ? 'is-active' : ''}`}>
          <ToolIcon d={HOME_ICON} className="h-3.5 w-3.5" />
          <span className="truncate">Home</span>
        </Link>
        <button type="button" onClick={() => void today()} className={item} title="Today's daily note (Alt+D)">
          <ToolIcon d={TODAY_ICON} className="h-3.5 w-3.5" />
          <span className="truncate">Today</span>
        </button>
        {TOOL_LINKS.map((l) => {
          const active = !l.href.includes('?') && pathname === l.href;
          return (
            <Link key={l.href} href={l.href} title={l.label} aria-current={active ? 'page' : undefined} className={`${item} ${active ? 'is-active' : ''}`}>
              <ToolIcon d={l.icon} className="h-3.5 w-3.5" />
              <span className="truncate">{l.short}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
