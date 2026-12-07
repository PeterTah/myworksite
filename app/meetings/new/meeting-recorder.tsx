'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import RichTextEditor from '@/components/rich-text-editor';
import { MicIcon } from '@/components/mic-button';
import { createNoteAction } from '@/app/actions';
import { useDictation } from '@/lib/speech/use-dictation';
import { copilotPrompt, detectBrowserAi, summarizeInBrowser, type BrowserAiKind } from '@/lib/ai/browser-ai';
import { editorHtmlToMarkdown, markdownToEditorHtml } from '@/lib/folder-mapping/note-format';

/*
 * Meeting capture: live transcript from the microphone, your own notes alongside,
 * then a summary with action items (browser AI or Copilot), saved as a note in notes/.
 * Rendered only in the browser (see meeting-recorder-loader), so localStorage is safe here.
 */

const DRAFT_KEY = 'logbook.meeting.draft';

interface Draft {
  title: string;
  customer: string;
  sr: string;
  transcript: string;
  notesHtml: string;
  summaryHtml: string;
  elapsedMs: number;
  startedAt: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

function emptyDraft(): Draft {
  return { title: `Meeting – ${stamp(new Date())}`, customer: '', sr: '', transcript: '', notesHtml: '', summaryHtml: '', elapsedMs: 0, startedAt: '' };
}

function loadDraft(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') as Partial<Draft> | null;
    if (saved && typeof saved === 'object') return { ...emptyDraft(), ...saved };
  } catch {
    // ignore a damaged draft
  }
  return emptyDraft();
}

const isBlank = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim() === '';

// "[01:23] text" lines become "- **01:23** text" list items in the saved note
function transcriptToMarkdown(transcript: string) {
  return transcript
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(.*)$/);
      return m ? `- **${m[1]}** ${m[2]}` : `- ${l}`;
    })
    .join('\n');
}

const fieldCls = 'w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500';
const btn = 'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnSecondary = `${btn} border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800`;

export default function MeetingRecorder() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [ai, setAi] = useState<BrowserAiKind | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProgress, setAiProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const transcriptRef = useRef<HTMLTextAreaElement>(null);

  // Recording time: total of finished stretches plus the one in progress
  const baseMsRef = useRef(draft.elapsedMs);
  const runningSinceRef = useRef<number | null>(null);
  const elapsed = () => baseMsRef.current + (runningSinceRef.current ? Date.now() - runningSinceRef.current : 0);
  const [elapsedMs, setElapsedMs] = useState(draft.elapsedMs);

  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);

  const onPhrase = useCallback((text: string) => {
    const line = `[${clock(elapsed())}] ${text}`;
    setDraft((d) => ({ ...d, transcript: d.transcript ? `${d.transcript.replace(/\n+$/, '')}\n${line}` : line }));
  }, []);

  const dictation = useDictation({ onFinal: onPhrase });
  const { listening } = dictation;

  // Bank the running stretch whenever listening stops, including when the browser stops it
  useEffect(() => {
    if (!listening && runningSinceRef.current) {
      baseMsRef.current += Date.now() - runningSinceRef.current;
      runningSinceRef.current = null;
    }
    if (!listening) return;
    const id = setInterval(() => setElapsedMs(elapsed()), 1000);
    return () => clearInterval(id);
  }, [listening]);

  // Keep a draft so a reload or a closed tab doesn't lose the meeting
  useEffect(() => {
    const id = setTimeout(() => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, elapsedMs: elapsed() }));
    }, 500);
    return () => clearTimeout(id);
  }, [draft]);

  // Warn before leaving while recording
  useEffect(() => {
    if (!listening) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [listening]);

  // Follow the newest transcript line while recording
  useEffect(() => {
    const el = transcriptRef.current;
    if (el && listening) el.scrollTop = el.scrollHeight;
  }, [draft.transcript, dictation.interim, listening]);

  useEffect(() => {
    let alive = true;
    detectBrowserAi().then((kind) => alive && setAi(kind));
    return () => {
      alive = false;
    };
  }, []);

  const startRecording = () => {
    setMessage(null);
    runningSinceRef.current = Date.now();
    if (!draft.startedAt) update({ startedAt: new Date().toISOString() });
    dictation.start();
  };

  const pause = () => {
    dictation.stop();
    if (runningSinceRef.current) {
      baseMsRef.current += Date.now() - runningSinceRef.current;
      runningSinceRef.current = null;
    }
    setElapsedMs(baseMsRef.current);
  };

  const notesMarkdown = () => (isBlank(draft.notesHtml) ? '' : editorHtmlToMarkdown(draft.notesHtml).trim());
  const hasTranscript = draft.transcript.trim() !== '';

  const copyForCopilot = async () => {
    const prompt = copilotPrompt(draft.transcript, notesMarkdown());
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage({
        kind: 'info',
        text:
          'Copied. Open Copilot in the Edge sidebar (Ctrl+Shift+.), paste and send. Then copy its answer and click "Paste Copilot\'s answer".' +
          (prompt.length > 10000 ? ' This transcript is long; if Copilot cuts it off, save the note first and ask Copilot to summarize the open page instead.' : ''),
      });
    } catch {
      setMessage({ kind: 'error', text: 'Could not copy to the clipboard. Select the transcript and copy it yourself.' });
    }
  };

  const pasteAnswer = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return setMessage({ kind: 'error', text: 'The clipboard is empty. Copy Copilot\'s answer first.' });
      update({ summaryHtml: markdownToEditorHtml(text).html });
      setMessage(null);
    } catch {
      setMessage({ kind: 'error', text: 'The browser blocked reading the clipboard. Click in the summary box and press Ctrl+V instead.' });
    }
  };

  const summarize = async () => {
    setAiBusy(true);
    setAiProgress(null);
    setMessage(null);
    try {
      const md = await summarizeInBrowser(draft.transcript, notesMarkdown(), (f) => setAiProgress(f));
      update({ summaryHtml: markdownToEditorHtml(md).html });
    } catch (error) {
      setMessage({ kind: 'error', text: `${error instanceof Error ? error.message : 'Summarizing failed.'} You can use "Copy for Copilot" instead.` });
    } finally {
      setAiBusy(false);
      setAiProgress(null);
    }
  };

  const buildMarkdown = () => {
    const started = draft.startedAt ? new Date(draft.startedAt) : new Date();
    const header = [`**Date:** ${stamp(started)}`, `**Length:** ${clock(elapsed())}`];
    if (draft.customer.trim()) header.push(`**Customer:** ${draft.customer.trim()}`);
    if (draft.sr.trim()) header.push(`**SR:** ${draft.sr.trim()}`);
    const summary = isBlank(draft.summaryHtml) ? '## Summary\n\n-\n\n## Action items\n\n- [ ] ' : editorHtmlToMarkdown(draft.summaryHtml).trim();
    const notes = notesMarkdown();
    return [header.join(' · '), summary, notes && `## Notes\n\n${notes}`, `## Transcript\n\n${transcriptToMarkdown(draft.transcript) || '_No transcript._'}`]
      .filter(Boolean)
      .join('\n\n') + '\n';
  };

  const save = async () => {
    if (listening) dictation.stop();
    setSaving(true);
    const result = await createNoteAction({
      title: draft.title.trim() || `Meeting – ${stamp(new Date())}`,
      description: draft.customer.trim() ? `Meeting with ${draft.customer.trim()}` : 'Meeting notes',
      category: 'Meetings',
      tags: ['meeting'],
      ...(draft.customer.trim() ? { customer: draft.customer.trim() } : {}),
      ...(draft.sr.trim() ? { sr: draft.sr.trim() } : {}),
      content: buildMarkdown(),
      contentType: 'markdown',
    });
    if (result.success && result.note) {
      localStorage.removeItem(DRAFT_KEY);
      router.push(`/kb/${result.note.slug}`);
    } else {
      setSaving(false);
      setMessage({ kind: 'error', text: result.error || 'Failed to save the meeting.' });
    }
  };

  const download = () => {
    const title = draft.title.trim() || 'Meeting';
    const blob = new Blob([`# ${title}\n\n${buildMarkdown()}`], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, '-').trim()}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const discard = () => {
    if (!confirm('Discard this meeting? The transcript, notes and summary will be lost.')) return;
    if (listening) dictation.stop();
    baseMsRef.current = 0;
    runningSinceRef.current = null;
    setElapsedMs(0);
    localStorage.removeItem(DRAFT_KEY);
    setDraft(emptyDraft());
    setMessage(null);
  };

  if (!dictation.supported) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-bold">Meeting notes</h1>
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Live transcription needs Microsoft Edge or Google Chrome, with LogBook opened at <code>http://localhost:3000</code> on this computer.
          Browsers only allow the microphone on secure pages, so it doesn&apos;t work from another device over plain http.
        </p>
      </div>
    );
  }

  const time = clock(elapsedMs);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Meeting notes</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Transcribes what your <strong>microphone</strong> hears. On a call, use speakers rather than a headset so the other people are picked up too.
          The draft is kept in this browser until you save.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <label htmlFor="m-title" className="mb-1 block text-sm font-medium">Title</label>
          <input id="m-title" className={fieldCls} value={draft.title} onChange={(e) => update({ title: e.target.value })} />
        </div>
        <div>
          <label htmlFor="m-customer" className="mb-1 block text-sm font-medium">Customer <span className="font-normal text-gray-500">(optional)</span></label>
          <input id="m-customer" className={fieldCls} value={draft.customer} onChange={(e) => update({ customer: e.target.value })} />
        </div>
        <div>
          <label htmlFor="m-sr" className="mb-1 block text-sm font-medium">SR number <span className="font-normal text-gray-500">(optional)</span></label>
          <input id="m-sr" className={fieldCls} value={draft.sr} onChange={(e) => update({ sr: e.target.value })} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {listening ? (
          <button type="button" onClick={pause} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>
            <span className="h-2.5 w-2.5 rounded-sm bg-white" /> Pause
          </button>
        ) : (
          <button type="button" onClick={startRecording} className={btnPrimary}>
            <MicIcon /> {hasTranscript ? 'Resume recording' : 'Start recording'}
          </button>
        )}
        <span className={`font-mono text-lg tabular-nums ${listening ? 'text-red-600 dark:text-red-400' : 'text-gray-500'}`} aria-live="off">
          {listening && <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-600 align-middle" />}
          {time}
        </span>
        {dictation.error && <span role="alert" className="text-sm text-red-600 dark:text-red-400">{dictation.error}</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <label htmlFor="m-transcript" className="mb-2 block text-sm font-medium">
            Transcript <span className="font-normal text-gray-500">— you can correct it here</span>
          </label>
          <textarea
            id="m-transcript"
            ref={transcriptRef}
            value={draft.transcript}
            onChange={(e) => update({ transcript: e.target.value })}
            placeholder="Press Start recording and speak. Each phrase appears here with its time."
            className="h-[360px] w-full resize-y rounded-lg border bg-white p-3 font-mono text-sm leading-relaxed dark:border-gray-700 dark:bg-gray-900"
          />
          <p className="mt-1 h-5 truncate text-sm italic text-gray-500" aria-live="polite">{listening ? dictation.interim : ''}</p>
        </div>
        <div>
          <span className="mb-2 block text-sm font-medium">
            Your notes <span className="font-normal text-gray-500">— optional; used for the summary</span>
          </span>
          <RichTextEditor variant="compact" content={draft.notesHtml} onChange={(html) => update({ notesHtml: html })} placeholder="Jot down anything important…" />
        </div>
      </div>

      <section className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold">Summary and action items</h2>
          {ai && ai !== 'none' && (
            <button type="button" onClick={summarize} disabled={!hasTranscript || aiBusy} className={btnPrimary} title="Uses the AI built into this browser; nothing leaves the computer">
              {aiBusy ? (aiProgress !== null && aiProgress < 1 ? `Downloading model ${Math.round(aiProgress * 100)}%…` : 'Summarizing…') : 'Summarize'}
            </button>
          )}
          <button type="button" onClick={copyForCopilot} disabled={!hasTranscript} className={btnSecondary}>Copy for Copilot</button>
          <button type="button" onClick={pasteAnswer} className={btnSecondary}>Paste Copilot&apos;s answer</button>
        </div>
        {message && (
          <p role={message.kind === 'error' ? 'alert' : 'status'} className={`text-sm ${message.kind === 'error' ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
            {message.text}
          </p>
        )}
        <RichTextEditor
          variant="compact"
          content={draft.summaryHtml}
          onChange={(html) => update({ summaryHtml: html })}
          placeholder="The summary, decisions and action items go here. Generate them, paste Copilot's answer, or type or dictate them."
        />
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={save} disabled={saving || (!hasTranscript && isBlank(draft.notesHtml) && isBlank(draft.summaryHtml))} className={btnPrimary}>
          {saving ? 'Saving…' : 'Save to LogBook'}
        </button>
        <button type="button" onClick={download} disabled={!hasTranscript && isBlank(draft.summaryHtml)} className={btnSecondary}>Download .md</button>
        <button type="button" onClick={discard} className={`${btn} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950`}>Discard</button>
      </div>
    </div>
  );
}
