'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useOpenToday, ToolIcon, TODAY_ICON } from '@/components/quick-links';

function readRecent(): string {
  try {
    return localStorage.getItem('kb-recent') ?? '[]';
  } catch {
    return '[]';
  }
}

const noop = () => () => {};

/** Notes opened recently in this browser (kept by the article page) */
export function RecentlyOpened({ known }: { known: string[] }) {
  const raw = useSyncExternalStore(noop, readRecent, () => '[]');
  let list: { slug: string; title: string; at: number }[] = [];
  try {
    list = JSON.parse(raw);
  } catch {
    // ignore
  }
  // Skip notes that were deleted since
  const items = list.filter((n) => known.includes(n.slug)).slice(0, 8);

  if (!items.length) return <p className="text-sm text-gray-500 dark:text-gray-400">Notes you open will show up here.</p>;
  return (
    <ul className="space-y-1">
      {items.map((n) => (
        <li key={n.slug}>
          <Link href={`/kb/${n.slug}`} className="block truncate rounded-md px-2 py-1.5 text-sm hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800">
            {n.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function QuickActions() {
  const today = useOpenToday();
  const btn = 'inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-900';
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => void today()} className={btn}>
        <ToolIcon d={TODAY_ICON} /> Today&apos;s note
      </button>
      <Link href="/notes/new?template=sr-case-notes&category=Service%20Request" className={btn}>
        <ToolIcon d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /> New SR case
      </Link>
      <Link href="/similar" className={btn}>
        <ToolIcon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" /> Find a similar case
      </Link>
      <Link href="/meetings/new" className={btn}>
        <ToolIcon d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3" /> Record a meeting
      </Link>
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('kb-open-palette', { detail: 'goto' }))} className={btn}>
        <ToolIcon d="M4 17l6-6-6-6M12 19h8" /> Jump to… <kbd className="text-xs text-gray-400">Ctrl P</kbd>
      </button>
    </div>
  );
}
