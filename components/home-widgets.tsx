'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useOpenToday, ToolIcon, TODAY_ICON } from '@/components/quick-links';
import { MOON_ICON, SUN_ICON } from '@/lib/ui-icons';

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

  if (!items.length) return <p className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">Notes you open will show up here.</p>;
  return (
    <ul className="p-3">
      {items.map((n) => (
        <li key={n.slug}>
          <Link href={`/kb/${n.slug}`} className="block truncate rounded-lg px-2 py-1.5 text-sm hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800">
            {n.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const HIDE_KEY = 'kb-greeting-hidden';
const HIDE_EVENT = 'kb-greeting-change';

function subscribeGreeting(cb: () => void) {
  window.addEventListener(HIDE_EVENT, cb);
  return () => window.removeEventListener(HIDE_EVENT, cb);
}

function readHidden(): string {
  try {
    return localStorage.getItem(HIDE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Greeting strip; closing it hides it until tomorrow. `today` is YYYY-MM-DD. */
export function Greeting({ greeting, dateLabel, today, children }: { greeting: string; dateLabel: string; today: string; children: React.ReactNode }) {
  const hidden = useSyncExternalStore(subscribeGreeting, readHidden, () => '') === today;
  if (hidden) return null;
  return (
    <section className="relative flex flex-wrap items-center gap-x-6 gap-y-3 overflow-hidden rounded-2xl border border-blue-100 bg-blue-50 py-[18px] pl-5 pr-14 dark:border-blue-900/60 dark:bg-blue-950/40">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-1/3 text-blue-300/50 dark:text-blue-700/40"
        style={{ backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)', backgroundSize: '16px 16px', maskImage: 'linear-gradient(to right, transparent, #000)' }}
      />
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-amber-500 shadow-sm dark:bg-gray-800">
          <ToolIcon d={greeting === 'Good evening' ? MOON_ICON : SUN_ICON} className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-xl font-semibold leading-6 text-blue-900 dark:text-blue-100">{greeting}</h2>
          <p className="text-[13px] leading-5 text-blue-800/80 dark:text-blue-200/80">{dateLabel}</p>
        </div>
      </div>
      <div className="relative flex flex-wrap gap-2">{children}</div>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(HIDE_KEY, today);
          } catch {
            // storage unavailable
          }
          window.dispatchEvent(new Event(HIDE_EVENT));
        }}
        className="absolute right-6 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-blue-900 hover:bg-white/70 dark:text-blue-100 dark:hover:bg-gray-800"
        title="Hide until tomorrow"
        aria-label="Hide the greeting until tomorrow"
      >
        <ToolIcon d="M6 6l12 12M18 6 6 18" />
      </button>
    </section>
  );
}

type Tone = 'solid' | 'blue' | 'plain';
const TILE: Record<Tone, string> = {
  solid: 'bg-white/15',
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400',
  plain: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

function CardBody({ icon, title, sub, keys, tone = 'plain' }: { icon: string; title: string; sub: string; keys?: string; tone?: Tone }) {
  return (
    <>
      <span className="flex w-full items-center justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${TILE[tone]}`}>
          <ToolIcon d={icon} className="h-[18px] w-[18px]" />
        </span>
        {keys && <kbd className={`key-hint max-lg:hidden ${tone === 'solid' ? 'border-white/25! bg-white/15! text-white!' : ''}`}>{keys}</kbd>}
      </span>
      <span className="mt-auto block pt-3 font-display text-[15px] font-semibold leading-5 tracking-tight">{title}</span>
      <span className={`mt-0.5 block text-[13px] leading-5 ${tone === 'solid' ? 'text-blue-100' : 'text-gray-500 dark:text-gray-400'}`}>{sub}</span>
    </>
  );
}

export function QuickActions({ todayLabel }: { todayLabel: string }) {
  const today = useOpenToday();
  const card = 'panel flex min-h-[123px] flex-col p-4 text-left transition hover:border-blue-300! hover:shadow-md dark:hover:border-blue-700!';
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.535fr_1.535fr_1fr_1fr_1fr]">
      <button
        type="button"
        onClick={() => void today()}
        className="flex min-h-[123px] flex-col rounded-2xl bg-blue-600 p-4 text-left text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
      >
        <CardBody icon={TODAY_ICON} title="Today’s note" sub={todayLabel} keys="Alt D" tone="solid" />
      </button>
      <Link href="/notes/new?template=sr-case-notes&category=Service%20Request" className={`${card} border-blue-200! dark:border-blue-900!`}>
        <CardBody icon="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 3h6v3H9zM9 13l2 2 4-4" title="New SR case" sub="Start from the SR template" tone="blue" />
      </Link>
      <Link href="/similar" className={card}>
        <CardBody icon="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35M8 11l2 2 4-4" title="Find a similar case" sub="Search past SRs" keys="Alt S" />
      </Link>
      <Link href="/meetings/new" className={card}>
        <CardBody icon="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3" title="Record a meeting" sub="Transcribe & summarise" />
      </Link>
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('kb-open-palette', { detail: 'goto' }))} className={card}>
        <CardBody icon="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 8l3 3-3 3M12 15h5" title="Jump to…" sub="Any note or SR" keys="Ctrl P" />
      </button>
    </div>
  );
}
