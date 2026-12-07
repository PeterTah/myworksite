'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { importNoteAction } from '@/app/actions';

/**
 * "⋯" menu for occasional actions: import a Markdown file, download a backup, restore one.
 * The command palette reaches the same actions through the "kb-import" / "kb-restore" events.
 */
export default function HeaderMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onImport = () => importRef.current?.click();
    const onRestore = () => restoreRef.current?.click();
    window.addEventListener('kb-import', onImport);
    window.addEventListener('kb-restore', onRestore);
    return () => {
      window.removeEventListener('kb-import', onImport);
      window.removeEventListener('kb-restore', onRestore);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !wrapRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const backup = async () => {
    setOpen(false);
    setBusy('Preparing backup…');
    try {
      const res = await fetch('/api/backup');
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-logbook-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      alert('Failed to create backup');
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('Importing…');
    try {
      const result = await importNoteAction(file.name, await file.text());
      if (result.success && result.note) router.push(`/kb/${result.note.slug}`);
      else alert(result.error || 'Failed to import note');
    } catch {
      alert('Failed to import file');
    } finally {
      setBusy(null);
    }
  };

  const restore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm(`Restore notes from “${file.name}”? Notes in the backup are added to your knowledge base.`)) return;
    setBusy('Restoring…');
    try {
      const form = new FormData();
      form.append('backup', file);
      const result = await fetch('/api/backup/restore', { method: 'POST', body: form }).then((r) => r.json());
      if (result.success) {
        alert(`Backup restored. Imported ${result.imported} notes.`);
        router.refresh();
      } else alert(`Restore failed: ${result.errors?.join(', ') ?? 'unknown error'}`);
    } catch {
      alert('Failed to restore backup');
    } finally {
      setBusy(null);
    }
  };

  const item = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700';

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        title={busy ?? 'More actions'}
        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-gray-300 hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        {busy ? (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        )}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); importRef.current?.click(); }}>
            Import a Markdown file…
          </button>
          <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button role="menuitem" type="button" className={item} onClick={() => void backup()}>
            Download a backup
          </button>
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); restoreRef.current?.click(); }}>
            Restore from a backup…
          </button>
          <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); window.dispatchEvent(new Event('kb-edit-banner')); }}>
            Edit banner…
          </button>
          <a role="menuitem" href="/templates" className={item} onClick={() => setOpen(false)}>Templates</a>
          <a role="menuitem" href="/trash" className={item} onClick={() => setOpen(false)}>Trash</a>
          <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })); }}>
            Keyboard shortcuts <kbd className="ml-auto text-xs text-gray-400">?</kbd>
          </button>
        </div>
      )}
      <input ref={importRef} type="file" accept=".md,text/markdown" hidden onChange={(e) => void importFile(e)} />
      <input ref={restoreRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => void restore(e)} />
    </div>
  );
}
