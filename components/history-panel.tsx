'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { diffLines, type Change } from 'diff';

interface Version {
  id: string;
  at: number;
  size: number;
}

function when(ms: number) {
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function ago(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** Unified diff with unchanged stretches folded */
function DiffView({ changes }: { changes: Change[] }) {
  const rows: { kind: 'add' | 'del' | 'same' | 'fold'; text: string }[] = [];
  changes.forEach((c, i) => {
    const lines = c.value.replace(/\n$/, '').split('\n');
    if (c.added || c.removed) {
      for (const l of lines) rows.push({ kind: c.added ? 'add' : 'del', text: l });
      return;
    }
    const first = i === 0;
    const last = i === changes.length - 1;
    const keepTop = first ? 0 : 3;
    const keepBottom = last ? 0 : 3;
    if (lines.length <= keepTop + keepBottom + 1) {
      for (const l of lines) rows.push({ kind: 'same', text: l });
      return;
    }
    for (const l of lines.slice(0, keepTop)) rows.push({ kind: 'same', text: l });
    rows.push({ kind: 'fold', text: `${lines.length - keepTop - keepBottom} unchanged lines` });
    for (const l of lines.slice(lines.length - keepBottom)) rows.push({ kind: 'same', text: l });
  });

  if (!rows.some((r) => r.kind === 'add' || r.kind === 'del')) {
    return <p className="p-4 text-sm text-gray-500">This version is identical to the current text.</p>;
  }
  return (
    <pre className="overflow-auto text-[12.5px] leading-relaxed font-mono">
      {rows.map((r, i) => (
        <div
          key={i}
          className={
            r.kind === 'add'
              ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
              : r.kind === 'del'
                ? 'bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200'
                : r.kind === 'fold'
                  ? 'bg-gray-100 text-gray-500 italic dark:bg-gray-800 dark:text-gray-400'
                  : 'text-gray-700 dark:text-gray-300'
          }
        >
          <span className="inline-block w-5 select-none text-center opacity-60">{r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : r.kind === 'fold' ? '⋯' : ' '}</span>
          {r.text || ' '}
        </div>
      ))}
    </pre>
  );
}

/**
 * Lists saved versions of a note or file and shows what changed between a version and
 * the current text. Restoring keeps the current text as a version too, so nothing is lost.
 */
export default function HistoryPanel({ docKey, onRestored }: { docKey: string; onRestored?: () => void }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [current, setCurrent] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      fetch(`/api/history?key=${encodeURIComponent(docKey)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.error) throw new Error(d.error);
          setVersions(d.versions);
          setCurrent(d.current ?? '');
          const first = d.versions[0]?.id ?? null;
          setSelected(first);
        })
        .catch((e: Error) => setError(e.message)),
    [docKey],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    fetch(`/api/history?key=${encodeURIComponent(docKey)}&id=${selected}`)
      .then((r) => r.json())
      .then((d) => live && setText(d.content ?? null))
      .catch(() => live && setText(null));
    return () => {
      live = false;
    };
  }, [docKey, selected]);

  // Old version on the left of the diff, current text on the right
  const changes = useMemo(() => (text === null ? null : diffLines(text, current)), [text, current]);

  const restore = async () => {
    if (!selected || !confirm('Restore this version? The current text is kept in history, so you can undo this.')) return;
    setBusy(true);
    const r = await fetch('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: docKey, id: selected }) }).then((x) => x.json());
    setBusy(false);
    if (r.error) return setError(r.error);
    await load();
    onRestored?.();
  };

  if (error) return <p className="p-4 text-sm text-red-600">{error}</p>;
  if (!versions) return <p className="p-4 text-sm text-gray-500">Loading history…</p>;
  if (!versions.length)
    return (
      <p className="p-4 text-sm text-gray-500">
        No earlier versions yet. A version is kept every time this is saved (for auto-saved files, once per editing session).
      </p>
    );

  return (
    <div className="grid min-h-0 gap-4 md:grid-cols-[240px_1fr]">
      <ol className="max-h-[70vh] space-y-1 overflow-auto" aria-label="Versions">
        {versions.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => setSelected(v.id)}
              aria-pressed={selected === v.id}
              className={`w-full rounded-md px-3 py-2 text-left text-sm ${selected === v.id ? 'bg-blue-100 dark:bg-blue-900/60' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}
            >
              <div className="font-medium">{when(v.at)}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {ago(v.at)} · {(v.size / 1024).toFixed(1)} KB
              </div>
            </button>
          </li>
        ))}
      </ol>
      <div className="min-w-0 rounded-lg border dark:border-gray-700">
        <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2 text-sm dark:border-gray-700">
          <span className="flex-1 text-gray-600 dark:text-gray-300">
            Changes since this version: <span className="text-red-700 dark:text-red-300">− removed since</span> · <span className="text-emerald-700 dark:text-emerald-300">+ added since</span>
          </span>
          <button type="button" disabled={busy} onClick={() => void restore()} className="rounded-md bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Restoring…' : 'Restore this version'}
          </button>
        </div>
        <div className="max-h-[65vh] overflow-auto">{changes ? <DiffView changes={changes} /> : <p className="p-4 text-sm text-gray-500">Loading…</p>}</div>
      </div>
    </div>
  );
}
