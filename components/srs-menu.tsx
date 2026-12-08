'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FollowUpBadge } from '@/components/note-extras';
import type { SrMenu as SrMenuData } from '@/lib/srs';

export const NEW_SR_HREF = '/notes/new?template=sr-case-notes&category=Service%20Request';

/** Sidebar menu: SRs whose follow-up is due, and a link to the tracker */
export default function SrsMenu({ data, open, onToggle }: { data: SrMenuData; open: boolean; onToggle: () => void }) {
  const pathname = decodeURIComponent(usePathname());
  const row = 'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm';
  const idle = 'text-gray-700 hover:bg-gray-100 hover:text-blue-600 dark:text-gray-300 dark:hover:bg-gray-800';
  const active = 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300';

  return (
    <nav aria-label="Service Requests" className="mb-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 text-left">
          <svg className={`h-3 w-3 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
          </svg>
          <h2 className="truncate whitespace-nowrap text-lg font-bold" title="Service Requests">SRs</h2>
          {data.dueCount > 0 && (
            <span
              title={`${data.dueCount} follow-up${data.dueCount === 1 ? '' : 's'} due`}
              className="rounded-full bg-red-600 px-1.5 text-xs font-semibold leading-5 text-white tabular-nums"
            >
              {data.dueCount}
            </span>
          )}
        </button>
        <Link
          href={NEW_SR_HREF}
          title="New SR"
          aria-label="New SR"
          className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </Link>
      </div>

      {open && (
        <div className="space-y-0.5">
          {data.due.map((r) => (
            <Link key={r.slug} href={`/kb/${r.slug}`} title={r.title} className={`${row} ${pathname === `/kb/${r.slug}` ? active : idle}`}>
              <span className="min-w-0 flex-1 truncate">
                {r.sr ?? r.title}
                {r.customer && <span className="text-gray-400"> · {r.customer}</span>}
              </span>
              <FollowUpBadge followUp={r.followUp} today={data.today} quiet />
            </Link>
          ))}
          {data.dueCount > data.due.length && (
            <Link href="/srs" className="block px-2 py-1 text-xs text-red-600 hover:underline dark:text-red-400">
              +{data.dueCount - data.due.length} more due
            </Link>
          )}

          {data.total === 0 ? (
            <p className="px-2 py-1 text-xs text-gray-400">No SRs yet. Use + to add one.</p>
          ) : (
            <Link href="/srs" className={`${row} ${pathname === '/srs' ? active : idle}`}>
              <span className="flex-1">SR tracker</span>
              <span className="text-xs text-gray-400" title={`${data.active} active of ${data.total}`}>{data.active} active</span>
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
