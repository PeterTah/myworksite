'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { linkMentionAction } from '@/app/actions';
import { useLive } from '@/lib/use-live';

/** Remembers recently opened notes for the quick switcher (Ctrl+P) */
export function RecentTracker({ slug, title }: { slug: string; title: string }) {
  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem('kb-recent') ?? '[]') as { slug: string; title: string; at: number }[];
      const next = [{ slug, title, at: Date.now() }, ...list.filter((n) => n.slug !== slug)].slice(0, 30);
      localStorage.setItem('kb-recent', JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  }, [slug, title]);
  return null;
}

/** Who else has this note open, and a reload prompt when it's saved elsewhere */
export function LiveNoteBar({ slug }: { slug: string }) {
  const router = useRouter();
  const [changed, setChanged] = useState<'saved' | 'deleted' | null>(null);
  const others = useLive(`kb:${slug}`, 'view', (e) => {
    if (e.slug === slug && (e.action === 'saved' || e.action === 'deleted')) setChanged(e.action);
  });

  if (!changed && !others.viewers) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm dark:border-blue-900 dark:bg-blue-950/40">
      {others.viewers > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Also open in {others.viewers} other window{others.viewers > 1 ? 's' : ''}
          {others.editors > 0 && <strong className="font-medium"> · {others.editors} editing</strong>}
        </span>
      )}
      {changed === 'saved' && (
        <span className="inline-flex items-center gap-2">
          This note was just updated.
          <button
            type="button"
            onClick={() => {
              setChanged(null);
              router.refresh();
            }}
            className="rounded-md bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-700"
          >
            Show latest
          </button>
        </span>
      )}
      {changed === 'deleted' && <span>This note was moved to the trash in another window.</span>}
    </div>
  );
}

/** Copies the note as plain text, ready to paste into a ticketing system */
export function CopyCaseUpdate({ targetId }: { targetId: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const el = document.getElementById(targetId);
    if (!el) return;
    await navigator.clipboard.writeText(el.innerText.replace(/\n{3,}/g, '\n\n').trim());
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800">
      {done ? 'Copied ✓' : 'Copy as case update'}
    </button>
  );
}

export function LinkMentionButton({ sourceSlug, title }: { sourceSlug: string; title: string }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending || state === 'done'}
      onClick={() =>
        start(async () => {
          const r = await linkMentionAction(sourceSlug, title);
          setState(r.success ? 'done' : 'error');
          if (r.success) router.refresh();
        })
      }
      className="shrink-0 rounded-md border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100 disabled:opacity-60 dark:border-gray-600 dark:hover:bg-gray-800"
      title={`Turn this mention into a [[${title}]] link`}
    >
      {state === 'done' ? 'Linked' : state === 'error' ? 'Not found' : pending ? 'Linking…' : 'Link'}
    </button>
  );
}

export function Highlighted({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) parts.push(text.slice(at, a));
    parts.push(
      <mark key={i} className="rounded bg-yellow-200 px-0.5 text-inherit dark:bg-yellow-700/60">
        {text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  parts.push(text.slice(at));
  return <>{parts}</>;
}

export function StatusBadge({ status }: { status?: string }) {
  if (!status) return null;
  const color =
    status === 'open'
      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200'
      : status === 'waiting'
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
        : status === 'resolved'
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
          : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200';
  const label = { open: 'Open', waiting: 'Waiting on customer', resolved: 'Resolved', closed: 'Closed' }[status] ?? status;
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${color}`}>{label}</span>;
}

export function TagLink({ tag }: { tag: string }) {
  return (
    <Link href={`/tags/${encodeURIComponent(tag)}`} className="text-xs bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-3 py-1.5 rounded hover:ring-1 hover:ring-blue-400">
      #{tag}
    </Link>
  );
}
