'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import MicButton from '@/components/mic-button';
import { appendSpoken } from '@/lib/speech/use-dictation';
import { logSrUpdateAction } from '@/app/actions';
import { formatSrDate } from '@/lib/sr-template';
import { SEVERITIES, SR_STATUSES, addDays, localDate, statusInfo } from '@/lib/sr';
import { markOwnSave, shortDay } from '@/components/note-extras';

const LOG_TYPES = ['Customer Inbound', 'Customer Outbound', 'No Contact', 'Service Provider', 'Internal'];
const OWNERS = ['Support', 'Customer', 'Engineering'];

const TEXT_FIELDS = [
  { key: 'current', label: 'Current status', placeholder: 'Where the issue stands now', rows: 2 },
  { key: 'actions', label: 'Actions taken', placeholder: 'One per line', rows: 3 },
  { key: 'findings', label: 'Findings', placeholder: 'One per line', rows: 2 },
  { key: 'next', label: 'Next steps', placeholder: 'One per line', rows: 2 },
] as const;
type TextKey = (typeof TEXT_FIELDS)[number]['key'];

/** One field as Markdown: a single line stays inline, several lines become a list */
function mdField(label: string, value: string): string {
  const lines = value.split('\n').map((l) => l.trim().replace(/^[-*•]\s*/, '')).filter(Boolean);
  if (!lines.length) return '';
  if (lines.length === 1) return `**${label}:** ${lines[0]}`;
  return `**${label}:**\n\n${lines.map((l) => `- ${l}`).join('\n')}`;
}

export interface LogUpdateProps {
  slug: string;
  status: string;
  severity?: string;
  followUp?: string;
  /** Button style: a labelled button (note page) or a small icon (tracker rows) */
  variant?: 'button' | 'icon';
}

/** Adds a dated CASE NOTES UPDATE to the top of an SR note and sets its status / next follow-up */
export default function SrLogUpdate({ slug, status, severity, followUp, variant = 'button' }: LogUpdateProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === 'button' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          <PenIcon /> Log update
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Log update"
          aria-label="Log update"
          className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800"
        >
          <PenIcon />
        </button>
      )}
      {open && <LogUpdateDialog slug={slug} status={status} severity={severity} followUp={followUp} onClose={() => setOpen(false)} />}
    </>
  );
}

function PenIcon() {
  return (
    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function LogUpdateDialog({ slug, status, severity, followUp, onClose }: Omit<LogUpdateProps, 'variant'> & { onClose: () => void }) {
  const router = useRouter();
  const [logType, setLogType] = useState('Customer Outbound');
  const [text, setText] = useState<Record<TextKey, string>>({ current: '', actions: '', findings: '', next: '' });
  const [owner, setOwner] = useState('Support');
  const [newStatus, setNewStatus] = useState(status);
  const [newSeverity, setNewSeverity] = useState(severity ?? '');
  const [newFollowUp, setNewFollowUp] = useState(followUp ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const today = localDate();
  const hasText = Object.values(text).some((v) => v.trim());

  const save = () => {
    const changes = [
      newStatus !== status && `**Status:** ${statusInfo(newStatus)?.label ?? newStatus}`,
      newFollowUp && newFollowUp !== followUp && `**Next follow-up:** ${shortDay(newFollowUp)}`,
      newSeverity !== (severity ?? '') && newSeverity && `**Severity:** ${SEVERITIES.find((s) => s.value === newSeverity)?.label}`,
    ].filter(Boolean);
    const entry = [
      `### Update · ${formatSrDate(new Date())} · ${logType}`,
      mdField('Current Status', text.current),
      mdField('Actions Taken', text.actions),
      mdField('Findings', text.findings),
      mdField('Next Steps', text.next),
      `**Owner:** ${owner}`,
      changes.join(' · '),
      '---',
    ].filter(Boolean).join('\n\n');

    setError(null);
    startTransition(async () => {
      markOwnSave(slug);
      const result = await logSrUpdateAction(slug, entry, { status: newStatus, severity: newSeverity, followUp: newFollowUp });
      if (!result.success) {
        setError(result.error ?? 'Could not save the update');
        return;
      }
      onClose();
      router.refresh();
    });
  };

  const input = 'w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-900';
  const label = 'mb-1 block text-xs font-medium text-gray-600 dark:text-gray-300';
  const quick = 'rounded border border-gray-300 px-2 py-1 text-xs hover:border-blue-400 hover:text-blue-600 dark:border-gray-700';

  return (
    <div className="fixed inset-0 z-[130] flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-log-title"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="w-full max-w-2xl space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-800 dark:bg-gray-950"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="sr-log-title" className="text-lg font-semibold">Log update</h2>
          <span className="text-xs text-gray-500">{formatSrDate(new Date())}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sr-log-type" className={label}>Log type</label>
            <select id="sr-log-type" value={logType} onChange={(e) => setLogType(e.target.value)} className={input}>
              {LOG_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sr-owner" className={label}>Owner (who acts next)</label>
            <select id="sr-owner" value={owner} onChange={(e) => setOwner(e.target.value)} className={input}>
              {OWNERS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
        </div>

        {TEXT_FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`sr-${f.key}`} className={label}>{f.label}</label>
            <div className="relative">
              <textarea
                id={`sr-${f.key}`}
                rows={f.rows}
                value={text[f.key]}
                onChange={(e) => setText({ ...text, [f.key]: e.target.value })}
                placeholder={f.placeholder}
                autoFocus={f.key === 'current'}
                className={`${input} pr-10`}
              />
              <div className="absolute right-1.5 top-1.5">
                <MicButton label={f.label.toLowerCase()} onText={(t) => setText((v) => ({ ...v, [f.key]: appendSpoken(v[f.key], t) }))} />
              </div>
            </div>
          </div>
        ))}

        <fieldset className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-3 dark:border-gray-800">
          <legend className="px-1 text-xs font-semibold">After this update</legend>
          <div>
            <label htmlFor="sr-status" className={label}>Status</label>
            <select id="sr-status" value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className={input}>
              {SR_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sr-severity" className={label}>Severity</label>
            <select id="sr-severity" value={newSeverity} onChange={(e) => setNewSeverity(e.target.value)} className={input}>
              <option value="">—</option>
              {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sr-followup" className={label}>Next follow-up</label>
            <input id="sr-followup" type="date" value={newFollowUp} onChange={(e) => setNewFollowUp(e.target.value)} className={input} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button type="button" className={quick} onClick={() => setNewFollowUp(addDays(today, 1))}>+1 day</button>
              <button type="button" className={quick} onClick={() => setNewFollowUp(addDays(today, 2))}>+2 days</button>
              <button type="button" className={quick} onClick={() => setNewFollowUp(addDays(today, 7))}>+1 week</button>
              {newFollowUp && <button type="button" className={quick} onClick={() => setNewFollowUp('')}>None</button>}
            </div>
          </div>
        </fieldset>

        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPending || (!hasText && newStatus === status && newFollowUp === (followUp ?? ''))}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isPending ? 'Saving…' : 'Add update'}
          </button>
        </div>
        <p className="text-xs text-gray-500">The update is added at the top of the note with a UTC timestamp. Empty fields are left out.</p>
      </form>
    </div>
  );
}
