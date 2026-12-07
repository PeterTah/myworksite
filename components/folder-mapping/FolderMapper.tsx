'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fsApi } from '@/lib/folder-mapping/api';
import { useFM } from '@/lib/folder-mapping/store';
import { nodeKey } from '@/lib/folder-mapping/types';
import { DriveIcon, XIcon } from './Icons';

/**
 * Dialog for mapping a local folder. Opening it launches the operating system's
 * folder picker straight away; the path box is there for typing/pasting a path,
 * for drag-and-drop, and for systems without a native picker.
 */
export default function FolderMapper(props: {
  open: boolean;
  onClose: () => void;
  /** Called after a folder was mapped successfully (before onClose) */
  onMapped?: () => void;
  hint?: { path?: string; message?: string };
  autoPick?: boolean;
}) {
  // Mounted only while open, so each opening starts from a clean state
  return props.open ? <MapperDialog {...props} /> : null;
}

function MapperDialog({
  onClose,
  onMapped,
  hint,
  autoPick = true,
}: {
  onClose: () => void;
  /** Called after a folder was mapped successfully (before onClose) */
  onMapped?: () => void;
  /** Pre-fills the path box (e.g. a path dropped onto the tree) */
  hint?: { path?: string; message?: string };
  autoPick?: boolean;
}) {
  const [path, setPath] = useState(hint?.path ?? '');
  const [busy, setBusy] = useState<'picking' | 'mapping' | null>(null);
  const [error, setError] = useState<string | null>(hint?.message ?? null);
  const inputRef = useRef<HTMLInputElement>(null);
  const setRoots = useFM((s) => s.setRoots);
  const setExpanded = useFM((s) => s.setExpanded);
  const selectFolder = useFM((s) => s.selectFolder);

  const map = useCallback(
    async (target: string) => {
      if (!target.trim()) return;
      setBusy('mapping');
      setError(null);
      try {
        const { root, roots } = await fsApi.map(target);
        setRoots(roots);
        setExpanded(nodeKey(root.id, ''), true);
        selectFolder({ rootId: root.id, rel: '' });
        onMapped?.();
        onClose();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [onClose, onMapped, selectFolder, setExpanded, setRoots],
  );

  const browse = useCallback(async () => {
    setBusy('picking');
    setError(null);
    try {
      const picked = await fsApi.pick();
      setBusy(null);
      if (picked) {
        setPath(picked);
        await map(picked);
      }
    } catch (e) {
      setBusy(null);
      setError((e as Error).message);
      inputRef.current?.focus();
    }
  }, [map]);

  // On open: map a dropped path directly, otherwise launch the native picker.
  // Deferred with a timer so React's dev double-mount doesn't open two pickers.
  useEffect(() => {
    const t = setTimeout(() => {
      if (hint?.path) void map(hint.path);
      else if (autoPick && !hint?.message) void browse();
      else inputRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
    // Run once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 backdrop-blur-[2px] fm-fade-in" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fm-map-title"
        onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}
        className="fm fm-dialog w-[min(560px,92vw)] rounded-xl p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--fm-accent-soft)] text-[var(--fm-accent)]">
              <DriveIcon width={18} height={18} />
            </span>
            <div>
              <h2 id="fm-map-title" className="text-[15px] font-semibold">Map a local folder</h2>
              <p className="text-[12.5px] text-[var(--fm-muted)]">Its folders and files appear in the tree and stay in sync with your disk.</p>
            </div>
          </div>
          <button onClick={onClose} disabled={!!busy} className="fm-icon-btn" aria-label="Close">
            <XIcon />
          </button>
        </div>

        <button
          onClick={browse}
          disabled={!!busy}
          className="mb-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--fm-border-strong)] px-4 py-6 text-[13.5px] transition-colors hover:border-[var(--fm-accent)] hover:bg-[var(--fm-accent-soft)] disabled:opacity-70"
        >
          {busy === 'picking' ? (
            <>
              <span className="fm-spinner" /> Waiting for the folder picker… (it may open behind this window)
            </>
          ) : (
            <>Browse for a folder…</>
          )}
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void map(path);
          }}
        >
          <label htmlFor="fm-path" className="mb-1.5 block text-[12px] font-medium text-[var(--fm-muted)]">
            Or enter a folder path
          </label>
          <div className="flex gap-2">
            <input
              id="fm-path"
              ref={inputRef}
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder={typeof navigator !== 'undefined' && /Win/.test(navigator.platform) ? 'C:\\Users\\you\\Documents\\Notes' : '/Users/you/Documents/Notes'}
              spellCheck={false}
              className="fm-input flex-1 font-mono text-[13px]"
            />
            <button type="submit" disabled={!!busy || !path.trim()} className="fm-btn-primary">
              {busy === 'mapping' ? 'Mapping…' : 'Map folder'}
            </button>
          </div>
        </form>

        {error && <p className="mt-3 rounded-md bg-[var(--fm-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--fm-danger)]">{error}</p>}
      </div>
    </div>
  );
}
