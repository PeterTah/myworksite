'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Template } from '@/lib/templates';
import { TEMPLATE_VARIABLES } from '@/lib/template-vars';

const EMPTY: Template = { id: '', name: '', description: '', title: '{{title}}', category: '', subcategory: '', tags: [], body: '' };
const field = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900';

export default function TemplateManager() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [edit, setEdit] = useState<Template | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      fetch('/api/templates')
        .then((r) => r.json())
        .then((d) => setTemplates(d.templates)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!edit) return;
    const r = await fetch('/api/templates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edit) }).then((x) => x.json());
    if (r.error) return setError(r.error);
    setError('');
    setEdit(null);
    await load();
  };

  const remove = async (t: Template) => {
    if (!confirm(`Delete the template “${t.name}”?`)) return;
    await fetch('/api/templates', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id }) });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Templates</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Start notes from a template in <Link href="/notes/new" className="text-blue-600 hover:underline dark:text-blue-400">Create New Note</Link> or the command palette (Ctrl+K). Stored as Markdown in <code>notes/_templates/</code>.
          </p>
        </div>
        <button type="button" onClick={() => setEdit({ ...EMPTY })} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
          + New template
        </button>
      </div>

      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              Name
              <input className={field} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required autoFocus />
            </label>
            <label className="text-sm">
              Description
              <input className={field} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            </label>
            <label className="text-sm">
              Note title pattern
              <input className={field} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="e.g. Runbook: {{title}}" />
            </label>
            <label className="text-sm">
              Tags (comma separated)
              <input
                className={field}
                value={edit.tags.join(', ')}
                onChange={(e) => setEdit({ ...edit, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
              />
            </label>
            <label className="text-sm">
              Category
              <input className={field} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
            </label>
            <label className="text-sm">
              Sub-category
              <input className={field} value={edit.subcategory} onChange={(e) => setEdit({ ...edit, subcategory: e.target.value })} />
            </label>
          </div>
          <label className="block text-sm">
            Content (Markdown)
            <textarea className={`${field} min-h-[320px] font-mono`} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} spellCheck={false} />
          </label>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Variables:{' '}
            {TEMPLATE_VARIABLES.map((v) => (
              <code key={v.name} title={v.example} className="mr-2 rounded bg-gray-100 px-1 dark:bg-gray-800">{`{{${v.name}}}`}</code>
            ))}
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700">Save template</button>
            <button type="button" onClick={() => setEdit(null)} className="rounded-lg border px-4 py-2 text-sm dark:border-gray-700">Cancel</button>
          </div>
        </form>
      )}

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <li key={t.id} className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <h2 className="font-semibold">{t.name}</h2>
            <p className="mt-1 flex-1 text-sm text-gray-500 dark:text-gray-400">{t.description || 'No description'}</p>
            <p className="mt-2 text-xs text-gray-400">
              {[t.category, t.subcategory].filter(Boolean).join(' / ') || 'Any category'}
              {t.tags.length ? ` · ${t.tags.map((x) => `#${x}`).join(' ')}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <Link href={`/notes/new?template=${t.id}`} className="rounded-md bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700">Use</Link>
              <button type="button" onClick={() => setEdit(t)} className="rounded-md border px-3 py-1.5 dark:border-gray-700">Edit</button>
              <button type="button" onClick={() => void remove(t)} className="rounded-md border px-3 py-1.5 text-red-600 dark:border-gray-700 dark:text-red-400">Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
