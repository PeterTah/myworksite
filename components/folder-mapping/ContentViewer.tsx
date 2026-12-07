'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { ApiError, fsApi } from '@/lib/folder-mapping/api';
import { useFM, type ViewMode } from '@/lib/folder-mapping/store';
import { onFsChange } from '@/lib/folder-mapping/events';
import { isTextKind, kindOf, languageOf } from '@/lib/folder-mapping/file-types';
import { baseName, parentRel } from '@/lib/folder-mapping/types';
import Breadcrumbs from './Breadcrumbs';
import CodeEditor, { type CodeEditorHandle } from './CodeEditor';
import MarkdownViewer, { type MarkdownViewerHandle } from './MarkdownViewer';
import RichNoteEditor from './RichNoteEditor';
import HistoryPanel from '@/components/history-panel';
import { historyKeyFor } from '@/lib/folder-mapping/builtin';
import { FileIcon, StarIcon } from './Icons';

type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

const AUTOSAVE_MS = 800;

const MODES = { markdown: ['rich', 'edit', 'split', 'preview'], html: ['edit', 'split', 'preview'] } as const;
const MODE_LABELS = { rich: 'Rich text', edit: 'Markdown', source: 'Source', split: 'Split', preview: 'Preview' };
const MODE_TITLES: Record<ViewMode, string> = {
  rich: 'Edit with formatting (saved as Markdown)',
  edit: 'Edit the source text',
  split: 'Source and preview side by side',
  preview: 'Read only',
};

/** Right pane: shows the open file and, for text formats, edits and auto-saves it. */
export default function ContentViewer() {
  const openFile = useFM((s) => s.openFile);
  if (!openFile) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--fm-canvas)] text-center text-[var(--fm-muted)]">
        <FileIcon kind="markdown" size={44} />
        <p className="text-[13.5px]">Select a file to read or edit it here.</p>
        <p className="text-[12px] opacity-75">Markdown, text, code, HTML, images, PDF and Word documents are supported.</p>
      </div>
    );
  }
  // Keyed so every file gets fresh editor state
  return <FileView key={`${openFile.rootId}:${openFile.rel}`} rootId={openFile.rootId} rel={openFile.rel} />;
}

function FileView({ rootId, rel }: { rootId: string; rel: string }) {
  const name = baseName(rel);
  const kind = kindOf(name);
  const viewMode = useFM((s) => s.viewMode);
  const setViewMode = useFM((s) => s.setViewMode);
  const favorites = useFM((s) => s.favorites);
  const toggleFavorite = useFM((s) => s.toggleFavorite);
  const isFav = favorites.some((f) => f.rootId === rootId && f.rel === rel);

  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>(() => (isTextKind(kind) || kind === 'docx' ? 'loading' : 'ready'));
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [docHtml, setDocHtml] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [rawVersion, setRawVersion] = useState(0);
  /** Bumped whenever the text is replaced from disk, so the rich editor reloads */
  const [docVersion, setDocVersion] = useState(0);
  const [showHistory, setShowHistory] = useState(false);

  // Refs mirror state for use inside timers, unload handlers and watcher callbacks
  const saved = useRef('');
  const mtime = useRef<number | undefined>(undefined);
  const latest = useRef('');
  const saving = useRef(false);

  /** Every content change goes through here so `latest` is always current */
  const updateContent = useCallback((v: string) => {
    latest.current = v;
    setContent(v);
  }, []);

  const textual = isTextKind(kind);

  const loadText = useCallback(
    () =>
      fsApi.readText(rootId, rel).then(
        (r) => {
          saved.current = r.content;
          mtime.current = r.mtime;
          updateContent(r.content);
          setDocVersion((v) => v + 1);
          setSaveState('saved');
          setStatus('ready');
        },
        (e: ApiError) => {
          if (e.status === 404) setStatus('missing');
          else {
            setError(e.message);
            setStatus('error');
          }
        },
      ),
    [rootId, rel, updateContent],
  );

  useEffect(() => {
    if (textual) {
      fsApi.readText(rootId, rel).then(
        (r) => {
          saved.current = r.content;
          mtime.current = r.mtime;
          updateContent(r.content);
          setStatus('ready');
        },
        (e: ApiError) => {
          setError(e.message);
          setStatus(e.status === 404 ? 'missing' : 'error');
        },
      );
    } else if (kind === 'docx') {
      fsApi
        .readDocx(rootId, rel)
        .then((r) => {
          setDocHtml(DOMPurify.sanitize(r.html));
          setStatus('ready');
        })
        .catch((e: ApiError) => {
          setStatus(e.status === 404 ? 'missing' : 'error');
          setError(e.message);
        });
    }
  }, [kind, textual, updateContent, rootId, rel]);

  /* ---------------------------------------------------------- saving */

  const save = useCallback(
    async (force = false) => {
      if (saving.current) return;
      const text = latest.current;
      if (text === saved.current && !force) return;
      saving.current = true;
      setSaveState('saving');
      try {
        const r = await fsApi.write(rootId, rel, text, force ? undefined : mtime.current);
        saved.current = text;
        mtime.current = r.mtime;
        setSaveState(latest.current === text ? 'saved' : 'dirty');
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setSaveState('conflict');
        else {
          setSaveState('error');
          setError((e as Error).message);
        }
      } finally {
        saving.current = false;
      }
    },
    [rootId, rel],
  );

  // Debounced auto-save
  useEffect(() => {
    if (status !== 'ready' || !textual || saveState === 'conflict') return;
    if (content === saved.current) return;
    setSaveState((s) => (s === 'saving' ? s : 'dirty'));
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
    // saveState is deliberately left out: a finished save must not re-trigger this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, status, textual, save]);

  // Retry once a save finishes while newer edits are waiting
  useEffect(() => {
    if (saveState === 'dirty' && !saving.current && latest.current !== saved.current) {
      const t = setTimeout(() => void save(), AUTOSAVE_MS);
      return () => clearTimeout(t);
    }
  }, [saveState, save]);

  // Flush unsaved edits when switching files or closing the tab
  useEffect(() => {
    const flush = () => {
      if (latest.current !== saved.current && mtime.current !== undefined) {
        // If a save is still in flight its new mtime isn't known yet, so skip the conflict check
        void fsApi.write(rootId, rel, latest.current, saving.current ? undefined : mtime.current, true).catch(() => {});
        saved.current = latest.current;
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [rootId, rel]);

  // Ctrl/Cmd+S saves immediately
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (textual) void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, textual]);

  /* ---------------------------------------------------------- live updates from disk */

  useEffect(
    () =>
      onFsChange((events) => {
        const hit = events.some((ev) => ev.rootId === rootId && (ev.files.includes(rel) || ev.rootMissing));
        if (!hit) return;
        if (!textual) {
          if (kind === 'docx') {
            fsApi.readDocx(rootId, rel).then((r) => setDocHtml(DOMPurify.sanitize(r.html)), () => setStatus('missing'));
          } else setRawVersion(Date.now());
          return;
        }
        fsApi.readText(rootId, rel).then(
          (r) => {
            if (Math.abs(r.mtime - (mtime.current ?? 0)) <= 1) return; // our own save
            if (latest.current === saved.current) {
              // No local edits: take the disk version
              saved.current = r.content;
              mtime.current = r.mtime;
              updateContent(r.content);
              setDocVersion((v) => v + 1);
              setSaveState('saved');
            } else setSaveState('conflict');
          },
          (e: ApiError) => e.status === 404 && setStatus('missing'),
        );
      }),
    [rootId, rel, textual, kind, updateContent],
  );

  /* ---------------------------------------------------------- split view scroll sync */

  const editorRef = useRef<CodeEditorHandle>(null);
  const previewRef = useRef<MarkdownViewerHandle>(null);
  const onEditorScroll = useCallback((r: number) => previewRef.current?.scrollToRatio(r), []);

  const openLinked = useCallback(
    (target: string) => {
      useFM.getState().selectFolder({ rootId, rel: parentRel(target) });
      useFM.getState().openFileRef({ rootId, rel: target, name: baseName(target) });
    },
    [rootId],
  );

  /* ---------------------------------------------------------- render */

  const modes: readonly ViewMode[] | undefined = kind === 'markdown' || kind === 'html' ? MODES[kind] : undefined;
  // HTML files have no rich mode: show them rendered instead
  const mode: ViewMode = !modes ? 'edit' : modes.includes(viewMode) ? viewMode : 'preview';

  let body: React.ReactNode;
  if (status === 'loading') body = <Centered><span className="fm-spinner" /> Loading…</Centered>;
  else if (status === 'missing') body = <Centered>This file was moved, renamed or deleted on disk.</Centered>;
  else if (status === 'error') body = <Centered tone="error">{error}</Centered>;
  else if (kind === 'image') {
    body = (
      <div className="fm-checker flex h-full items-center justify-center overflow-auto p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fsApi.rawUrl(rootId, rel, rawVersion)} alt={name} className="max-h-full max-w-full rounded shadow-lg" />
      </div>
    );
  } else if (kind === 'pdf') {
    body = <iframe title={name} src={fsApi.rawUrl(rootId, rel, rawVersion)} className="h-full w-full border-0 bg-white" />;
  } else if (kind === 'docx') {
    body = <MarkdownViewer source={docHtml} isHtml rootId={rootId} fileRel={rel} />;
  } else if (kind === 'binary') {
    body = <Centered>No preview for this file type.</Centered>;
  } else {
    const editor = (
      <CodeEditor
        ref={editorRef}
        value={content}
        onChange={updateContent}
        language={kind === 'markdown' ? 'markdown' : kind === 'html' ? 'xml' : languageOf(name)}
        wrap={kind === 'markdown' || kind === 'text'}
        lineNumbers={kind === 'code' || kind === 'html'}
        onScrollRatio={mode === 'split' ? onEditorScroll : undefined}
      />
    );
    const preview =
      kind === 'markdown' ? (
        <MarkdownViewer ref={previewRef} source={content} rootId={rootId} fileRel={rel} onOpenLink={openLinked} />
      ) : (
        // Untrusted HTML: rendered in a sandbox with scripts disabled
        <iframe title={`${name} preview`} sandbox="" srcDoc={content} className="h-full w-full border-0 bg-white" />
      );
    body =
      mode === 'rich' ? (
        <RichNoteEditor key={docVersion} initial={content} rootId={rootId} fileRel={rel} onChange={updateContent} />
      ) : mode === 'edit' ? (
        editor
      ) : mode === 'preview' ? (
        preview
      ) : (
        <div className="grid h-full min-h-0 grid-cols-2">
          <div className="min-h-0 border-r border-[var(--fm-border)]">{editor}</div>
          <div className="min-h-0">{preview}</div>
        </div>
      );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--fm-canvas)]">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--fm-border)] px-4 py-1.5">
        <FileIcon kind={kind} />
        <div className="min-w-[8rem] flex-1">
          <Breadcrumbs rootId={rootId} rel={rel} isFile />
        </div>
        {textual && status === 'ready' && <SaveBadge state={saveState} />}
        {textual && status === 'ready' && (
          <button onClick={() => setShowHistory(true)} className="fm-icon-btn" title="Version history" aria-label="Version history">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" />
            </svg>
          </button>
        )}
        <button
          onClick={() => toggleFavorite({ rootId, rel, name })}
          className={`fm-icon-btn ${isFav ? 'text-amber-400' : ''}`}
          title={isFav ? 'Remove from favorites' : 'Add to favorites'}
          aria-pressed={isFav}
        >
          <StarIcon width={15} height={15} filled={isFav} />
        </button>
        {modes && status === 'ready' && (
          <div className="fm-segmented flex rounded-md p-0.5 text-[12px]" role="group" aria-label="View mode">
            {modes.map((m) => (
              <button key={m} onClick={() => setViewMode(m)} aria-pressed={mode === m} title={MODE_TITLES[m]} className={`whitespace-nowrap rounded px-2.5 py-1 ${mode === m ? 'fm-seg-active' : ''}`}>
                {MODE_LABELS[kind === 'html' && m === 'edit' ? 'source' : m]}
              </button>
            ))}
          </div>
        )}
      </div>

      {saveState === 'conflict' && (
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--fm-border)] bg-[var(--fm-warn-soft)] px-4 py-2 text-[12.5px]">
          <span className="flex-1">This file changed on disk while you were editing.</span>
          <button className="fm-btn" onClick={() => void loadText()}>Discard mine and reload</button>
          <button className="fm-btn-primary" onClick={() => void save(true)}>Keep mine</button>
        </div>
      )}
      {saveState === 'error' && (
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--fm-border)] bg-[var(--fm-danger-soft)] px-4 py-2 text-[12.5px] text-[var(--fm-danger)]">
          <span className="flex-1">Could not save: {error}</span>
          <button className="fm-btn" onClick={() => void save()}>Retry</button>
        </div>
      )}

      <div className="min-h-0 flex-1">{body}</div>

      {showHistory && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-auto bg-black/40 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && setShowHistory(false)}>
          <div role="dialog" aria-modal="true" aria-label={`History of ${name}`} className="w-full max-w-5xl rounded-xl border border-[var(--fm-border)] bg-[var(--fm-canvas)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center gap-3">
              <h2 className="flex-1 truncate text-[15px] font-semibold">History: {name}</h2>
              <button onClick={() => setShowHistory(false)} className="fm-btn">Close</button>
            </div>
            <HistoryPanel
              docKey={historyKeyFor(rootId, rel)}
              onRestored={() => {
                setShowHistory(false);
                void loadText();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SaveBadge({ state }: { state: SaveState }) {
  const label = { saved: 'Saved', dirty: 'Edited', saving: 'Saving…', conflict: 'Conflict', error: 'Not saved' }[state];
  const color =
    state === 'saved' ? 'text-[var(--fm-muted)]' : state === 'conflict' || state === 'error' ? 'text-[var(--fm-danger)]' : 'text-[var(--fm-accent)]';
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-[11.5px] ${color}`} aria-live="polite">
      <span className={`h-1.5 w-1.5 rounded-full bg-current ${state === 'saving' ? 'animate-pulse' : ''}`} />
      {label}
    </span>
  );
}

function Centered({ children, tone }: { children: React.ReactNode; tone?: 'error' }) {
  return (
    <div className={`flex h-full items-center justify-center gap-2 p-6 text-center text-[13px] ${tone === 'error' ? 'text-[var(--fm-danger)]' : 'text-[var(--fm-muted)]'}`}>
      {children}
    </div>
  );
}
