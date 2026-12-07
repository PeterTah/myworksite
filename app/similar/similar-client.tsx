'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { SimilarHit } from '@/lib/search/engine';
import { Highlighted, StatusBadge } from '@/components/note-extras';
import MicButton from '@/components/mic-button';
import { appendSpoken } from '@/lib/speech/use-dictation';

interface Result {
  hits: SimilarHit[];
  signatures: { kbs: string[]; versions: string[]; errors: string[] };
  indexing?: boolean;
}

/** Paste a log, error or case description; find past notes and files about the same problem */
export default function SimilarClient() {
  const [text, setText] = useState('');
  const [files, setFiles] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const r = await fetch('/api/similar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, files }) })
      .then((x) => x.json())
      .catch(() => null);
    setBusy(false);
    setResult(r);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Seen this before?</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Paste an error, a log excerpt or a case description. Matches are found by error messages (with hostnames, IPs, IDs and times ignored), vendor KB numbers and product versions, then by text.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        className="space-y-3"
      >
        <div className="relative">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void run();
          }}
          placeholder={'e.g.\n2026-11-30T10:12:44Z ERROR vLCM enablement failed: Unable to retrieve cluster image from esx-04.corp.local\nKB 377913'}
          className="min-h-[200px] w-full rounded-xl border border-gray-300 bg-white p-3 pr-12 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
          autoFocus
        />
        <MicButton label="the description" className="absolute right-2 top-2" onText={(t) => setText((v) => appendSpoken(v, t))} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy || !text.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Searching…' : 'Find similar'}
          </button>
          <label className="inline-flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} /> Include local folders
          </label>
          <span className="text-xs text-gray-500">Ctrl+Enter</span>
        </div>
      </form>

      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-gray-500">Recognised:</span>
            {result.signatures.errors.length > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-red-800 dark:bg-red-900/50 dark:text-red-200">{result.signatures.errors.length} error line{result.signatures.errors.length > 1 ? 's' : ''}</span>}
            {result.signatures.kbs.map((k) => (
              <span key={k} className="rounded bg-purple-100 px-2 py-0.5 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200">KB {k}</span>
            ))}
            {result.signatures.versions.map((v) => (
              <span key={v} className="rounded bg-gray-200 px-2 py-0.5 dark:bg-gray-700">{v}</span>
            ))}
            {!result.signatures.errors.length && !result.signatures.kbs.length && !result.signatures.versions.length && <span className="text-gray-500">no error lines, KB numbers or versions; matching by text only</span>}
          </div>

          {result.hits.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 py-8 text-center text-gray-500 dark:border-gray-700">
              Nothing similar yet. When you solve it, write it up so next time it shows here.
            </p>
          ) : (
            <ol className="space-y-3">
              {result.hits.map((h) => (
                <li key={h.id} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={h.href} className="text-lg font-semibold hover:text-blue-600">{h.title}</Link>
                    <StatusBadge status={h.status} />
                    <span className="text-xs text-gray-400">{h.kind === 'fs' ? `${h.rootName} / ${h.rel}` : [h.category, h.subcategory].filter(Boolean).join(' / ')}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {h.evidence.kbs.map((k) => (
                      <span key={k} className="rounded bg-purple-100 px-2 py-0.5 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200">Same KB {k}</span>
                    ))}
                    {h.evidence.versions.map((v) => (
                      <span key={v} className="rounded bg-gray-200 px-2 py-0.5 dark:bg-gray-700">{v}</span>
                    ))}
                  </div>
                  {h.evidence.lines.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {h.evidence.lines.map((l, i) => (
                        <li key={i} className="font-mono text-xs">
                          <span className="mr-2 rounded bg-red-100 px-1.5 text-red-800 dark:bg-red-900/50 dark:text-red-200">{Math.round(l.similarity * 100)}%</span>
                          <span className="break-words text-gray-700 dark:text-gray-300">{l.match}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                      <Highlighted {...h.snippet} />
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
