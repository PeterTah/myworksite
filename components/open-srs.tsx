'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FollowUpBadge, SeverityBadge, StatusBadge } from '@/components/note-extras';
import { ToolIcon } from '@/components/quick-links';
import { ALERT_ICON } from '@/lib/ui-icons';

export interface OpenSrItem {
  slug: string;
  number: string;
  title: string;
  detail: string;
  status: string;
  severity?: string;
  followUp?: string;
  ago: string;
  /** Not touched for a while */
  stale: boolean;
  active: boolean;
}

const TABS: { id: string; label: string; match: (r: OpenSrItem) => boolean }[] = [
  { id: 'all', label: 'All open', match: (r) => r.active },
  { id: 'new', label: 'New', match: (r) => r.status === 'new' },
  { id: 'progress', label: 'In progress', match: (r) => r.status === 'investigating' || r.status === 'monitoring' },
  { id: 'waiting', label: 'Waiting', match: (r) => r.status.startsWith('waiting') },
  { id: 'resolved', label: 'Resolved', match: (r) => r.status === 'resolved' },
];
const MAX = 8;

/** Home page list of SRs, filtered by status */
export default function OpenSrs({ rows, today }: { rows: OpenSrItem[]; today: string }) {
  const [tab, setTab] = useState('all');
  const list = rows.filter(TABS.find((t) => t.id === tab)!.match);

  return (
    <>
      <div className="flex flex-wrap gap-1 px-5 pb-3" role="group" aria-label="Filter SRs by status">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium ${
              tab === t.id ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
            }`}
          >
            {t.label} <span className="font-mono text-[11px] opacity-70">{rows.filter(t.match).length}</span>
          </button>
        ))}
      </div>
      {list.length ? (
        <ul>
          {list.slice(0, MAX).map((r) => (
            <li key={r.slug} className="flex items-center gap-4 border-t border-gray-200 px-5 py-3 dark:border-gray-800">
              <span className="hidden w-[136px] shrink-0 truncate font-mono text-xs text-gray-500 dark:text-gray-400 sm:block">{r.number}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/kb/${r.slug}`} className="block truncate text-sm font-medium hover:text-blue-600">{r.title}</Link>
                <p className="flex items-center gap-1.5 text-xs leading-5 text-gray-500 dark:text-gray-400">
                  <SeverityBadge severity={r.severity} short />
                  <span className="truncate">{r.detail}</span>
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={r.status} />
                {r.followUp ? (
                  <FollowUpBadge followUp={r.followUp} today={today} quiet />
                ) : (
                  <span className={`inline-flex items-center gap-1 font-mono text-[11px] ${r.stale ? 'font-medium text-red-700 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
                    {r.stale && <ToolIcon d={ALERT_ICON} className="h-3 w-3" />}
                    {r.ago}
                  </span>
                )}
              </div>
            </li>
          ))}
          {list.length > MAX && (
            <li className="border-t border-gray-200 px-5 py-2.5 text-[13px] dark:border-gray-800">
              <Link href="/srs" className="text-blue-600 hover:underline dark:text-blue-400">{list.length - MAX} more in the SR tracker</Link>
            </li>
          )}
        </ul>
      ) : (
        <p className="border-t border-gray-200 px-5 py-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
          {rows.length ? 'No SRs with this status.' : 'No SRs yet. Notes in the Service Request category show up here.'}
        </p>
      )}
    </>
  );
}
