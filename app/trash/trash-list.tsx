'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TrashItem } from '@/lib/trash';

const post = (body: unknown) =>
  fetch('/api/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

export default function TrashList() {
  const router = useRouter();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [days, setDays] = useState(30);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(0);

  const load = useCallback(
    () =>
      fetch('/api/trash')
        .then((r) => r.json())
        .then((d) => {
          setItems(d.items);
          setDays(d.retentionDays);
          setNow(Date.now());
        }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: 'restore' | 'delete', item: TrashItem) => {
    if (action === 'delete' && !confirm(`Delete “${item.title}” forever? This can't be undone.`)) return;
    const r = await post({ action, id: item.id });
    if (r.error) setMessage(r.error);
    else if (action === 'restore') {
      setMessage(`Restored “${item.title}”.`);
      router.refresh();
    }
    await load();
  };

  const empty = async () => {
    if (!confirm('Delete everything in the trash forever?')) return;
    await post({ action: 'empty' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Trash</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Deleted notes and local files stay here for {days} days, then are removed for good.
          </p>
        </div>
        {!!items?.length && (
          <button type="button" onClick={() => void empty()} className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950">
            Empty trash
          </button>
        )}
      </div>
      {message && <p role="status" className="text-sm text-blue-700 dark:text-blue-300">{message}</p>}
      {items === null ? (
        <p className="text-gray-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 py-10 text-center text-gray-500 dark:border-gray-700">The trash is empty.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
          {items.map((i) => {
            const left = Math.max(0, days - Math.floor((now - i.deletedAt) / 86_400_000));
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className={`rounded px-2 py-0.5 text-xs ${i.kind === 'kb' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'}`}>
                  {i.kind === 'kb' ? 'Note' : i.isDir ? 'Folder' : 'File'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.title}</div>
                  <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                    {i.kind === 'kb' ? `notes/${i.origin}.md` : `${i.rootName} / ${i.origin}`} · deleted {new Date(i.deletedAt).toLocaleString()} · {left} day{left !== 1 ? 's' : ''} left
                  </div>
                </div>
                <button type="button" onClick={() => void act('restore', i)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700">
                  Restore
                </button>
                <button type="button" onClick={() => void act('delete', i)} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800">
                  Delete forever
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
