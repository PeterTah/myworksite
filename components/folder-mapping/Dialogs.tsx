'use client';

import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

/** Promise-based prompt/confirm dialogs and toasts styled like the rest of the workspace. */

interface PromptReq {
  id: number;
  kind: 'prompt' | 'confirm';
  title: string;
  message?: string;
  value?: string;
  okLabel?: string;
  danger?: boolean;
  /** Characters of `value` to pre-select (e.g. the name without its extension) */
  selectTo?: number;
  resolve: (v: string | boolean | null) => void;
}

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

const useDialogStore = create<{ req: PromptReq | null; toasts: Toast[] }>(() => ({ req: null, toasts: [] }));

let reqId = 0;

export function promptText(opts: Omit<PromptReq, 'id' | 'kind' | 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => useDialogStore.setState({ req: { ...opts, id: ++reqId, kind: 'prompt', resolve: (v) => resolve(v as string | null) } }));
}

export function confirmAction(opts: Omit<PromptReq, 'id' | 'kind' | 'resolve' | 'value'>): Promise<boolean> {
  return new Promise((resolve) => useDialogStore.setState({ req: { ...opts, id: ++reqId, kind: 'confirm', resolve: (v) => resolve(!!v) } }));
}

let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++toastId;
  useDialogStore.setState((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
  setTimeout(() => useDialogStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 6000 : 3000);
}

export function DialogHost() {
  const req = useDialogStore((s) => s.req);
  const toasts = useDialogStore((s) => s.toasts);

  return (
    <>
      {req && <RequestDialog key={req.id} req={req} />}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`fm fm-toast pointer-events-auto rounded-lg px-4 py-2.5 text-[13px] shadow-xl ${t.tone === 'error' ? 'fm-toast-error' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}

function RequestDialog({ req }: { req: PromptReq }) {
  const [value, setValue] = useState(req.value ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (req.kind === 'prompt') {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(0, req.selectTo ?? req.value?.length ?? 0);
    } else okRef.current?.focus();
  }, [req]);

  const finish = (v: string | boolean | null) => {
    req.resolve(v);
    useDialogStore.setState({ req: null });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 fm-fade-in" onMouseDown={(e) => e.target === e.currentTarget && finish(null)}>
      <form
        role="dialog"
        aria-modal="true"
        className="fm fm-dialog w-[min(420px,92vw)] rounded-xl p-5 shadow-2xl"
        onKeyDown={(e) => e.key === 'Escape' && finish(null)}
        onSubmit={(e) => {
          e.preventDefault();
          finish(req.kind === 'prompt' ? value.trim() || null : true);
        }}
      >
        <h2 className="mb-1 text-[15px] font-semibold">{req.title}</h2>
        {req.message && <p className="mb-3 whitespace-pre-line text-[13px] text-[var(--fm-muted)]">{req.message}</p>}
        {req.kind === 'prompt' && <input ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} className="fm-input mb-1 w-full" />}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => finish(null)} className="fm-btn">
            Cancel
          </button>
          <button ref={okRef} type="submit" className={req.danger ? 'fm-btn-danger' : 'fm-btn-primary'}>
            {req.okLabel ?? 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
}
