'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { paramsToQuery, queryToParams, type SavedView, type ViewQuery } from '@/lib/view-query';
import type { ViewRow } from '@/lib/views';
import { Highlighted, StatusBadge } from '@/components/note-extras';

const STATUS = [
  { value: 'open', label: 'Open' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const input = 'w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900';

function date(iso?: string) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
}

/** Filter notes by text, category, tags and case fields; save the filter as a named view */
export default function ViewsClient() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = useMemo(() => paramsToQuery(new URLSearchParams(params.toString())), [params]);
  const activeId = params.get('view');

  const [draft, setDraft] = useState<ViewQuery>(query);
  const [rows, setRows] = useState<ViewRow[] | null>(null);
  const [indexing, setIndexing] = useState(false);
  const [views, setViews] = useState<SavedView[]>([]);
  const [categories, setCategories] = useState<string[]>([]);

  const loadViews = useCallback(
    () =>
      fetch('/api/views')
        .then((r) => r.json())
        .then((d) => setViews(d.views)),
    [],
  );

  useEffect(() => {
    void loadViews();
    fetch('/api/search')
      .then((r) => r.json())
      .then((d) => setCategories(d.categories ?? []))
      .catch(() => {});
  }, [loadViews]);

  // The URL is the source of truth, so filters can be bookmarked and shared
  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => live && setDraft(query));
    fetch(`/api/views/run?${queryToParams(query)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!live) return;
        setRows(d.rows);
        setIndexing(d.indexing);
      });
    return () => {
      live = false;
    };
  }, [query]);

  // "/views?view=<id>" alone (from the palette or a bookmark) opens that saved view's filters
  useEffect(() => {
    if (!activeId || [...params.keys()].some((k) => k !== 'view')) return;
    const v = views.find((x) => x.id === activeId);
    if (v) {
      const p = queryToParams(v.query);
      p.set('view', v.id);
      router.replace(`${pathname}?${p}`);
    }
  }, [activeId, params, views, router, pathname]);

  const apply = (q: ViewQuery, viewId?: string) => {
    const p = queryToParams(q);
    if (viewId) p.set('view', viewId);
    router.push(`${pathname}?${p}`);
  };

  const saveAs = async () => {
    const name = prompt('Name this view', views.find((v) => v.id === activeId && !v.builtin)?.name ?? '');
    if (!name) return;
    const existing = views.find((v) => v.id === activeId && !v.builtin);
    const r = await fetch('/api/views', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, query: draft, id: existing?.id }) }).then((x) => x.json());
    await loadViews();
    apply(draft, r.view.id);
  };

  const remove = async (v: SavedView) => {
    if (!confirm(`Delete the view “${v.name}”?`)) return;
    await fetch('/api/views', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: v.id }) });
    await loadViews();
  };

  const set = (patch: Partial<ViewQuery>) => setDraft({ ...draft, ...patch });
  const activeName = views.find((v) => v.id === activeId)?.name;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{activeName ?? 'Views'}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Filter notes by text, category, tags and case details. Save any filter as a view.</p>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Saved views">
        {views.map((v) => (
          <span key={v.id} className="inline-flex items-center">
            <button
              type="button"
              onClick={() => apply(v.query, v.id)}
              className={`rounded-full border px-3 py-1 text-sm ${activeId === v.id ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 hover:border-blue-400 dark:border-gray-700'}`}
            >
              {v.name}
            </button>
            {!v.builtin && (
              <button type="button" onClick={() => void remove(v)} className="ml-0.5 px-1 text-gray-400 hover:text-red-600" aria-label={`Delete view ${v.name}`}>
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
        className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 md:grid-cols-2 xl:grid-cols-4"
      >
        <label className="text-xs font-medium md:col-span-2">
          Text
          <input className={input} value={draft.q ?? ''} onChange={(e) => set({ q: e.target.value || undefined })} placeholder="Words, an error message, an SR number…" />
        </label>
        <label className="text-xs font-medium">
          Category
          <select className={input} value={draft.category ?? ''} onChange={(e) => set({ category: e.target.value || undefined })}>
            <option value="">Any</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium">
          Tags (all of)
          <input className={input} value={draft.tags?.join(', ') ?? ''} onChange={(e) => set({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} placeholder="vsan, upgrade" />
        </label>
        <label className="text-xs font-medium">
          Product
          <input className={input} value={draft.product ?? ''} onChange={(e) => set({ product: e.target.value || undefined })} />
        </label>
        <label className="text-xs font-medium">
          Customer
          <input className={input} value={draft.customer ?? ''} onChange={(e) => set({ customer: e.target.value || undefined })} />
        </label>
        <label className="text-xs font-medium">
          Version
          <input className={input} value={draft.version ?? ''} onChange={(e) => set({ version: e.target.value || undefined })} />
        </label>
        <label className="text-xs font-medium">
          Edited within
          <select className={input} value={draft.updatedWithinDays ?? ''} onChange={(e) => set({ updatedWithinDays: Number(e.target.value) || undefined })}>
            <option value="">Any time</option>
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
            <option value="365">1 year</option>
          </select>
        </label>
        <fieldset className="text-xs font-medium md:col-span-2">
          <legend>Case status</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {STATUS.map((s) => (
              <label key={s.value} className="inline-flex items-center gap-1.5 font-normal text-sm">
                <input
                  type="checkbox"
                  checked={draft.status?.includes(s.value) ?? false}
                  onChange={(e) => set({ status: e.target.checked ? [...(draft.status ?? []), s.value] : draft.status?.filter((x) => x !== s.value) })}
                />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-end gap-3 md:col-span-2">
          <label className="inline-flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={!!draft.untagged} onChange={(e) => set({ untagged: e.target.checked || undefined })} /> Untagged only
          </label>
          <label className="inline-flex items-center gap-1.5 text-sm" title="Also search Markdown and text files in mapped local folders (this computer only)">
            <input type="checkbox" checked={!!draft.includeFiles} onChange={(e) => set({ includeFiles: e.target.checked || undefined })} /> Include local files
          </label>
          <select className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900" value={draft.sort ?? ''} onChange={(e) => set({ sort: (e.target.value || undefined) as ViewQuery['sort'] })} aria-label="Sort">
            <option value="">Best order</option>
            <option value="updated">Recently edited</option>
            <option value="title">Title</option>
            <option value="relevance">Relevance</option>
          </select>
        </div>
        <div className="flex items-end justify-end gap-2 md:col-span-2 xl:col-span-4">
          <button type="button" onClick={() => apply({})} className="rounded-md border px-3 py-1.5 text-sm dark:border-gray-700">Clear</button>
          <button type="button" onClick={() => void saveAs()} className="rounded-md border px-3 py-1.5 text-sm dark:border-gray-700">Save as view…</button>
          <button type="submit" className="rounded-md bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700">Apply</button>
        </div>
      </form>

      <div>
        <p className="mb-2 text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
          {rows === null ? 'Loading…' : `${rows.length} result${rows.length !== 1 ? 's' : ''}`}
          {indexing && ' · still indexing local folders'}
        </p>
        {rows && rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                <tr>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Where</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">SR</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2 whitespace-nowrap">Edited</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-800 dark:bg-gray-950">
                {rows.map((r) => (
                  <tr key={r.href} className="align-top hover:bg-gray-50 dark:hover:bg-gray-900">
                    <td className="px-3 py-2 max-w-xl">
                      <Link href={r.href} className="font-medium text-blue-700 hover:underline dark:text-blue-300">{r.title}</Link>
                      {r.snippet && (
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                          <Highlighted {...r.snippet} />
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">{r.kind === 'fs' ? r.location : [r.category, r.subcategory].filter(Boolean).join(' / ')}</td>
                    <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                    <td className="px-3 py-2 tabular-nums">{r.sr}</td>
                    <td className="px-3 py-2">{r.product}{r.version ? ` ${r.version}` : ''}</td>
                    <td className="px-3 py-2">{r.customer}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs text-gray-500">{date(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
