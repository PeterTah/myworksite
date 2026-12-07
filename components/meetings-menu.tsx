'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ToolIcon } from '@/components/quick-links';
import type { MeetingsMenu as MeetingsMenuData } from '@/lib/meetings';

const MIC_ICON = 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "5 Dec" from an ISO date (fixed format, so the server and browser render the same text) */
function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : '';
}

/** Sidebar menu: record a meeting, the latest meetings, and a link to all of them */
export default function MeetingsMenu({ data, open, onToggle }: { data: MeetingsMenuData; open: boolean; onToggle: () => void }) {
  const pathname = decodeURIComponent(usePathname());
  const row = 'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm';
  const idle = 'text-gray-700 hover:bg-gray-100 hover:text-blue-600 dark:text-gray-300 dark:hover:bg-gray-800';
  const active = 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300';

  return (
    <nav aria-label="Meetings" className="mb-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 text-left">
          <svg className={`h-3 w-3 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
          </svg>
          <h2 className="truncate whitespace-nowrap text-lg font-bold">Meetings</h2>
        </button>
        <Link
          href="/meetings/new"
          title="Record a meeting"
          aria-label="Record a meeting"
          className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </Link>
      </div>

      {open && (
        <div className="space-y-0.5">
          <Link href="/meetings/new" className={`${row} ${pathname === '/meetings/new' ? active : idle}`}>
            <ToolIcon d={MIC_ICON} className="h-4 w-4 text-red-500" />
            Record a meeting
          </Link>

          {data.recent.map((m) => (
            <Link key={m.slug} href={`/kb/${m.slug}`} title={m.title} className={`${row} ${pathname === `/kb/${m.slug}` ? active : idle}`}>
              <span className="min-w-0 flex-1 truncate">{m.title}</span>
              <span className="shrink-0 text-xs text-gray-400">{shortDate(m.date)}</span>
            </Link>
          ))}

          {data.total === 0 ? (
            <p className="px-2 py-1 text-xs text-gray-400">No meetings yet. Recorded meetings appear here.</p>
          ) : (
            <Link href="/meetings" className={`${row} ${pathname === '/meetings' ? active : idle}`}>
              <span className="flex-1">All meetings</span>
              <span className="text-xs text-gray-400">{data.total}</span>
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
