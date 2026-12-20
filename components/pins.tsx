'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ToolIcon } from '@/components/quick-links';
import { CategoryChip } from '@/components/category-chip';
import { PIN_ICON } from '@/lib/ui-icons';

// Pinned notes are remembered in this browser only; note files are never changed
const KEY = 'kb-pins';
const EVENT = 'kb-pins-change';

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(EVENT, cb);
  };
}

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

function parse(raw: string): string[] {
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

function togglePin(slug: string) {
  const pins = parse(read());
  try {
    localStorage.setItem(KEY, JSON.stringify(pins.includes(slug) ? pins.filter((s) => s !== slug) : [slug, ...pins]));
  } catch {
    // storage unavailable
  }
  window.dispatchEvent(new Event(EVENT));
}

const usePins = () => parse(useSyncExternalStore(subscribe, read, () => '[]'));

export function PinButton({ slug, className = '' }: { slug: string; className?: string }) {
  const pinned = usePins().includes(slug);
  return (
    <button
      type="button"
      onClick={() => togglePin(slug)}
      aria-pressed={pinned}
      title={pinned ? 'Unpin from the home page' : 'Pin to the home page'}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[13px] font-medium hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-900 ${className}`}
    >
      <ToolIcon d={PIN_ICON} className="h-3 w-3" />
      {pinned ? 'Unpin' : 'Pin'}
    </button>
  );
}

export interface PinNote {
  slug: string;
  title: string;
  category: string;
  date: string;
}

function PinRow({ note }: { note: PinNote }) {
  return (
    <li className="flex items-center gap-3 p-2">
      <div className="min-w-0 flex-1">
        <Link href={`/kb/${note.slug}`} className="block truncate text-sm hover:text-blue-600">{note.title}</Link>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <CategoryChip name={note.category} />
          <span className="font-mono">{note.date}</span>
        </div>
      </div>
      <PinButton slug={note.slug} />
    </li>
  );
}

export function PinnedNotes({ notes, suggested }: { notes: PinNote[]; suggested: string[] }) {
  const pins = usePins();
  const bySlug = new Map(notes.map((n) => [n.slug, n]));
  const find = (slugs: string[]) => slugs.map((s) => bySlug.get(s)).filter((n): n is PinNote => !!n);
  const pinned = find(pins);
  const suggestions = find(suggested.filter((s) => !pins.includes(s))).slice(0, 3);

  return (
    <div className="p-5">
      {pinned.length > 0 ? (
        <ul className="-mx-2 -my-2">{pinned.map((n) => <PinRow key={n.slug} note={n} />)}</ul>
      ) : (
        <div className="flex gap-3 rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/40">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm dark:bg-gray-800 dark:text-blue-400">
            <ToolIcon d="m11 4 1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8zM19 3v4M21 5h-4M19 17v4M21 19h-4" />
          </span>
          <div>
            <p className="text-sm font-medium">Keep your go-to runbooks one click away</p>
            <p className="text-[13px] leading-[19px] text-gray-500 dark:text-gray-400">Pin notes from the list or start with a suggestion below. Pins are saved in this browser.</p>
          </div>
        </div>
      )}
      {suggestions.length > 0 && (
        <>
          <h3 className="eyebrow mb-2 mt-5">Suggested to pin</h3>
          <ul>{suggestions.map((n) => <PinRow key={n.slug} note={n} />)}</ul>
        </>
      )}
    </div>
  );
}
