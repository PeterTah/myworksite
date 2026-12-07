'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { convertNoteToMarkdownAction, listHtmlNotesAction } from '@/app/actions';
import { editorHtmlToMarkdown } from '@/lib/folder-mapping/note-format';

type Status = 'waiting' | 'done' | 'error';

/**
 * Converts notes saved by the old editor (HTML inside .md files) to real Markdown, using the
 * same converter as the editor. Each note's HTML version is kept in its History.
 */
export default function MigrateClient() {
  const router = useRouter();
  const [notes, setNotes] = useState<{ slug: string; title: string }[] | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);

  useEffect(() => {
    void listHtmlNotesAction().then(setNotes);
  }, []);

  const run = async () => {
    if (!notes) return;
    setRunning(true);
    for (const n of notes) {
      try {
        const note = await fetch(`/api/notes/${n.slug}`).then((r) => r.json());
        if (note.contentType !== 'html') {
          setStatus((s) => ({ ...s, [n.slug]: 'done' }));
          continue;
        }
        const md = editorHtmlToMarkdown(note.content);
        const r = await convertNoteToMarkdownAction(n.slug, md);
        setStatus((s) => ({ ...s, [n.slug]: r.success ? 'done' : 'error' }));
      } catch {
        setStatus((s) => ({ ...s, [n.slug]: 'error' }));
      }
    }
    setRunning(false);
    router.refresh();
  };

  const done = notes?.filter((n) => status[n.slug] === 'done').length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Convert notes to Markdown</h1>
        <p className="mt-1 max-w-3xl text-sm text-gray-500 dark:text-gray-400">
          Notes written with the old editor are stored as HTML inside their .md file, which other tools (Obsidian, VS Code, GitHub) don&apos;t read well. Converting rewrites them as plain Markdown. Formatting Markdown can&apos;t express (underline, highlight, alignment, sized images) is kept as small inline HTML. The HTML version of each note is kept in its <strong>History</strong>, so every conversion can be undone. Notes are also converted one at a time whenever you edit and save them.
        </p>
      </div>

      {notes === null ? (
        <p className="text-gray-500">Checking notes…</p>
      ) : notes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 py-8 text-center text-gray-500 dark:border-gray-700">All notes are already Markdown.</p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <button type="button" disabled={running || done === notes.length} onClick={() => void run()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {running ? `Converting… ${done}/${notes.length}` : done === notes.length ? 'All converted' : `Convert ${notes.length} note${notes.length > 1 ? 's' : ''}`}
            </button>
          </div>
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
            {notes.map((n) => (
              <li key={n.slug} className="flex items-center gap-3 px-4 py-2 text-sm">
                <Link href={`/kb/${n.slug}`} className="min-w-0 flex-1 truncate hover:text-blue-600">{n.title}</Link>
                <span className={status[n.slug] === 'done' ? 'text-emerald-600' : status[n.slug] === 'error' ? 'text-red-600' : 'text-gray-400'}>
                  {status[n.slug] === 'done' ? 'Converted' : status[n.slug] === 'error' ? 'Failed' : 'HTML'}
                </span>
                {status[n.slug] === 'done' && (
                  <Link href={`/kb/${n.slug}/history`} className="text-xs text-blue-600 hover:underline dark:text-blue-400">History</Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
