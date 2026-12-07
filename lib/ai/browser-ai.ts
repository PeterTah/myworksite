'use client';

/*
 * Meeting summaries with the AI built into the browser, when there is one.
 * Recent Edge and Chrome builds can expose an on-device model through the Prompt API
 * (`LanguageModel`) and the Summarizer API (`Summarizer`). Neither is guaranteed: it depends
 * on the browser version, flags and the computer, so everything here is detected at run time.
 * When neither exists the page falls back to "Copy for Copilot".
 */

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface CreateMonitor {
  addEventListener(type: 'downloadprogress', listener: (e: { loaded: number }) => void): void;
}
interface LanguageModelSession {
  prompt(input: string, options?: { responseConstraint?: object }): Promise<string>;
  destroy(): void;
}
interface LanguageModelApi {
  availability(options?: object): Promise<Availability>;
  create(options?: object): Promise<LanguageModelSession>;
}
interface SummarizerSession {
  summarize(input: string, options?: { context?: string }): Promise<string>;
  destroy(): void;
}
interface SummarizerApi {
  availability(options?: object): Promise<Availability>;
  create(options?: object): Promise<SummarizerSession>;
}

function apis() {
  const g = globalThis as unknown as { LanguageModel?: LanguageModelApi; Summarizer?: SummarizerApi };
  return { lm: g.LanguageModel, summarizer: g.Summarizer };
}

const LANG = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const SUMMARIZER_OPTIONS = {
  type: 'key-points',
  format: 'markdown',
  length: 'long',
  sharedContext: 'A transcript of a work meeting or call, captured by speech recognition, so it may contain recognition mistakes.',
  expectedInputLanguages: ['en'],
  outputLanguage: 'en',
};

export type BrowserAiKind = 'prompt' | 'summarizer' | 'none';

/** Which built-in AI this browser offers (a model may still need a one-time download) */
export async function detectBrowserAi(): Promise<BrowserAiKind> {
  const { lm, summarizer } = apis();
  try {
    if (lm && (await lm.availability(LANG)) !== 'unavailable') return 'prompt';
  } catch {
    // treat as missing
  }
  try {
    if (summarizer && (await summarizer.availability(SUMMARIZER_OPTIONS)) !== 'unavailable') return 'summarizer';
  } catch {
    // treat as missing
  }
  return 'none';
}

export interface MeetingSummary {
  summary: string[];
  decisions: string[];
  actionItems: { owner: string; task: string; due: string }[];
}

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'array', items: { type: 'string' } },
    decisions: { type: 'array', items: { type: 'string' } },
    actionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: { owner: { type: 'string' }, task: { type: 'string' }, due: { type: 'string' } },
        required: ['owner', 'task', 'due'],
      },
    },
  },
  required: ['summary', 'decisions', 'actionItems'],
};

const SYSTEM = `You summarize work meetings from a speech-recognition transcript and the user's own notes.
Write in English. Use only what the transcript and notes say; never invent names, dates or commitments.
- summary: 3 to 8 short bullet points covering what was discussed.
- decisions: what was agreed; empty if nothing was decided.
- actionItems: every task someone took on. owner is the person's name, or "Unassigned". due is the date or deadline said, or "".`;

/** The prompt pasted into Copilot when the browser has no built-in AI */
export function copilotPrompt(transcript: string, notes: string): string {
  return `Summarize this meeting. Reply in Markdown with exactly these three sections:

## Summary
3 to 8 bullet points covering what was discussed.

## Decisions
Bullet points of what was agreed (write "None" if nothing was decided).

## Action items
One checkbox per task, written as: - [ ] Owner – task – due date
Use "Unassigned" when no one took it on, and leave out the due date when none was said.

Use only what the transcript and my notes say. Do not invent names, dates or commitments. The transcript comes from speech recognition, so some words may be wrong.
${notes.trim() ? `\nMy notes:\n${notes.trim()}\n` : ''}
Transcript:
${transcript.trim()}`;
}

/** Markdown for the Summary, Decisions and Action items sections */
export function summaryToMarkdown(s: MeetingSummary): string {
  const bullets = (items: string[], empty: string) => (items.length ? items.map((x) => `- ${x.trim()}`).join('\n') : empty);
  const actions = s.actionItems.length
    ? s.actionItems.map((a) => `- [ ] ${[a.owner?.trim() || 'Unassigned', a.task.trim(), a.due?.trim()].filter(Boolean).join(' – ')}`).join('\n')
    : '- [ ] ';
  return `## Summary\n\n${bullets(s.summary, '-')}\n\n## Decisions\n\n${bullets(s.decisions, '- None')}\n\n## Action items\n\n${actions}\n`;
}

const monitor = (onProgress?: (fraction: number) => void) => (m: CreateMonitor) =>
  m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded));

// Splits text into pieces of at most `size` characters, on line breaks where possible
function chunks(text: string, size: number): string[] {
  const out: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    if (current && current.length + line.length + 1 > size) {
      out.push(current);
      current = '';
    }
    current += (current ? '\n' : '') + line;
    while (current.length > size) {
      out.push(current.slice(0, size));
      current = current.slice(size);
    }
  }
  if (current.trim()) out.push(current);
  return out;
}

async function withPrompt(lm: LanguageModelApi, transcript: string, notes: string, onProgress?: (f: number) => void): Promise<string> {
  const session = await lm.create({ ...LANG, initialPrompts: [{ role: 'system', content: SYSTEM }], monitor: monitor(onProgress) });
  try {
    const input = `${notes.trim() ? `My notes:\n${notes.trim()}\n\n` : ''}Transcript:\n${transcript.trim()}`;
    const raw = await session.prompt(input, { responseConstraint: SCHEMA });
    const parsed = JSON.parse(raw) as Partial<MeetingSummary>;
    return summaryToMarkdown({
      summary: Array.isArray(parsed.summary) ? parsed.summary.map(String) : [],
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions.map(String) : [],
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.filter((a) => a && a.task) : [],
    });
  } finally {
    session.destroy();
  }
}

// The Summarizer can't list action items, so that section is left for the user
async function withSummarizer(summarizer: SummarizerApi, transcript: string, onProgress?: (f: number) => void): Promise<string> {
  const session = await summarizer.create({ ...SUMMARIZER_OPTIONS, monitor: monitor(onProgress) });
  try {
    const parts: string[] = [];
    for (const piece of chunks(transcript, 12000)) parts.push((await session.summarize(piece)).trim());
    return `## Summary\n\n${parts.join('\n')}\n\n## Decisions\n\n-\n\n## Action items\n\n- [ ] \n`;
  } finally {
    session.destroy();
  }
}

/**
 * Summarizes with the browser's built-in AI and returns Markdown sections.
 * Must run from a click: the first use may download the model.
 */
export async function summarizeInBrowser(transcript: string, notes: string, onProgress?: (fraction: number) => void): Promise<string> {
  const { lm, summarizer } = apis();
  const kind = await detectBrowserAi();
  if (kind === 'prompt' && lm) {
    try {
      return await withPrompt(lm, transcript, notes, onProgress);
    } catch (error) {
      // Usually a transcript too long for the on-device model; the Summarizer works in pieces
      if (!summarizer) throw error;
    }
  }
  if (summarizer && (kind === 'summarizer' || kind === 'prompt')) return withSummarizer(summarizer, transcript, onProgress);
  throw new Error('This browser has no built-in AI. Use "Copy for Copilot" instead.');
}
