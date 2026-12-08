'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { updateSrAction, type SrPatch } from '@/app/actions';
import { FollowUpBadge, SeverityBadge, StatusBadge, markOwnSave } from '@/components/note-extras';
import SrLogUpdate from '@/components/sr-log-update';
import { NEW_SR_HREF } from '@/components/srs-menu';
import { SEVERITIES, SR_STATUSES, compareSrRows, followUpState, isActiveStatus, type SrRow } from '@/lib/sr';

export interface TrackerRow extends SrRow {
  /** Days since the note was created */
  ageDays?: number;
  /** Days since it was last changed */
  idleDays?: number;
}

type SortKey = 'attention' | 'sr' | 'customer' | 'product' | 'severity' | 'status' | 'age' | 'idle' | 'followUp';

interface Filters {
  status?: string;
  severity?: string;
  q?: string;
  view: 'table' | 'board';
}

const STATUS_ORDER = Object.fromEntries(SR_STATUSES.map((s, i) => [s.value, i]));
const sevNum = (s?: string) => (s ? Number(s.slice(1)) : 9);

export default function SrDashboard({ rows: serverRows, today, initial }: { rows: TrackerRow[]; today: string; initial: Filters }) {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(initial);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'attention', desc: false });
  // Inline edits show at once; they apply only until fresh server rows arrive (after the refresh)
  const [edits, setEdits] = useState<{ base: TrackerRow[]; map: Record<string, SrPatch> }>({ base: serverRows, map: {} });
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const rows = useMemo(() => {
    const pending = edits.base === serverRows ? edits.map : {};
    return serverRows.map((r) => ({ ...r, ...pending[r.slug] }) as TrackerRow);
  }, [serverRows, edits]);

  // Keep the filters in the address bar, so a filtered tracker can be bookmarked
  useEffect(() => {
    const p = new URLSearchParams();
    if (filters.status) p.set('status', filters.status);
    if (filters.severity) p.set('severity', filters.severity);
    if (filters.q) p.set('q', filters.q);
    if (filters.view === 'board') p.set('view', 'board');
    const qs = p.toString();
    window.history.replaceState(null, '', qs ? `/srs?${qs}` : '/srs');
  }, [filters]);

  const save = (slug: string, patch: SrPatch) => {
    setEdits((e) => {
      const map = e.base === serverRows ? e.map : {};
      return { base: serverRows, map: { ...map, [slug]: { ...map[slug], ...patch } } };
    });
    setError(null);
    markOwnSave(slug);
    startTransition(async () => {
      const result = await updateSrAction(slug, patch);
      if (!result.success) setError(result.error ?? 'Could not save');
      router.refresh();
    });
  };

  const active = rows.filter((r) => isActiveStatus(r.status));
  const overdue = active.filter((r) => followUpState(r.followUp, today) === 'overdue').length;
  const dueToday = active.filter((r) => followUpState(r.followUp, today) === 'today').length;
  const highSev = active.filter((r) => r.severity === 'S1' || r.severity === 'S2').length;
  const resolvedWeek = rows.filter((r) => !isActiveStatus(r.status) && (r.idleDays ?? 99) <= 7).length;

  const statusFilter = filters.status ?? 'active';
  const needle = filters.q?.trim().toLowerCase();
  // The board shows every status as a column, so it skips the status filter
  const searched = rows
    .filter((r) => !filters.severity || r.severity === filters.severity)
    .filter((r) => !needle || [r.sr, r.title, r.customer, r.product, r.version, r.escalation].some((v) => v?.toLowerCase().includes(needle)));
  const shown = searched
    .filter((r) => (statusFilter === 'all' ? true : statusFilter === 'active' ? isActiveStatus(r.status) : r.status === statusFilter))
    .sort((a, b) => {
      const by = (() => {
        switch (sort.key) {
          case 'sr': return (a.sr ?? a.title).localeCompare(b.sr ?? b.title, undefined, { numeric: true });
          case 'customer': return (a.customer ?? '~').localeCompare(b.customer ?? '~');
          case 'product': return (a.product ?? '~').localeCompare(b.product ?? '~');
          case 'severity': return sevNum(a.severity) - sevNum(b.severity);
          case 'status': return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
          case 'age': return (b.ageDays ?? 0) - (a.ageDays ?? 0);
          case 'idle': return (b.idleDays ?? 0) - (a.idleDays ?? 0);
          case 'followUp': return (a.followUp ?? '9999').localeCompare(b.followUp ?? '9999');
          default: return compareSrRows(a, b, today);
        }
      })();
      return sort.desc ? -by : by;
    });

  const chip = (value: string, label: string, count?: number) => (
    <button
      key={value}
      type="button"
      onClick={() => setFilters({ ...filters, status: value === 'active' ? undefined : value })}
      aria-pressed={statusFilter === value}
      className={`rounded-full border px-3 py-1 text-xs font-medium ${statusFilter === value
        ? 'border-blue-600 bg-blue-600 text-white'
        : 'border-gray-300 text-gray-700 hover:border-blue-400 dark:border-gray-700 dark:text-gray-300'}`}
    >
      {label}{count !== undefined && <span className="ml-1 tabular-nums opacity-70">{count}</span>}
    </button>
  );

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 pb-4 dark:border-gray-800">
        <div>
          <h1 className="text-3xl font-bold">SR tracker</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Every note in Service Request, most urgent first. Set severity, status and the next follow-up here or with <strong>Log update</strong> on an SR.
          </p>
        </div>
        <Link href={NEW_SR_HREF} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          New SR
        </Link>
      </div>

      {/* STATS */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Active" value={active.length} />
        <Stat label="Overdue follow-ups" value={overdue} tone={overdue ? 'red' : undefined} />
        <Stat label="Due today" value={dueToday} tone={dueToday ? 'amber' : undefined} />
        <Stat label="S1 / S2 active" value={highSev} />
        <Stat label="Resolved or closed this week" value={resolvedWeek} />
      </div>

      {/* FILTERS */}
      <div className="flex flex-wrap items-center gap-2">
        {chip('active', 'Active', active.length)}
        {chip('all', 'All', rows.length)}
        {SR_STATUSES.map((s) => chip(s.value, s.label, rows.filter((r) => r.status === s.value).length))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filters.q ?? ''}
          onChange={(e) => setFilters({ ...filters, q: e.target.value || undefined })}
          placeholder="Search SR #, customer, product…"
          aria-label="Search SRs"
          className="h-9 w-64 max-w-full rounded-md border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900"
        />
        <select
          value={filters.severity ?? ''}
          onChange={(e) => setFilters({ ...filters, severity: e.target.value || undefined })}
          aria-label="Severity"
          className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-900"
        >
          <option value="">All severities</option>
          {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <div className="ml-auto inline-flex rounded-md border border-gray-300 p-0.5 dark:border-gray-700" role="group" aria-label="Layout">
          {(['table', 'board'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setFilters({ ...filters, view: v })}
              aria-pressed={filters.view === v}
              className={`rounded px-3 py-1 text-sm capitalize ${filters.view === v ? 'bg-gray-200 font-medium dark:bg-gray-700' : 'text-gray-600 dark:text-gray-300'}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700">
          No SRs yet. Click <strong>New SR</strong>, or file a note under the <em>Service Request</em> category, and it shows up here.
        </div>
      ) : filters.view === 'board' ? (
        <Board rows={[...searched].sort((a, b) => compareSrRows(a, b, today))} today={today} onSave={save} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-500">No SRs match these filters.</p>
      ) : (
        <SrTable rows={shown} today={today} sort={sort} setSort={setSort} onSave={save} />
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'red' | 'amber' }) {
  const color = tone === 'red' ? 'text-red-600 dark:text-red-400' : tone === 'amber' ? 'text-amber-600 dark:text-amber-400' : '';
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <div className={`text-2xl font-bold tabular-nums ${color}`}>{value}</div>
      <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{label}</div>
    </div>
  );
}

const cellSelect = 'max-w-40 rounded border border-transparent bg-transparent py-0.5 pl-1 pr-6 text-xs hover:border-gray-300 focus:border-blue-500 focus:outline-none dark:hover:border-gray-600 dark:bg-gray-950 dark:[color-scheme:dark]';

function StatusSelect({ row, onSave }: { row: TrackerRow; onSave: (slug: string, p: SrPatch) => void }) {
  return (
    <div className="relative inline-block">
      <StatusBadge status={row.status} />
      <select
        value={row.status}
        onChange={(e) => onSave(row.slug, { status: e.target.value })}
        aria-label={`Status of ${row.sr ?? row.title}`}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {SR_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
    </div>
  );
}

function SeveritySelect({ row, onSave }: { row: TrackerRow; onSave: (slug: string, p: SrPatch) => void }) {
  return (
    <div className="relative inline-block min-w-8">
      {row.severity ? <SeverityBadge severity={row.severity} short /> : <span className="text-xs text-gray-400">—</span>}
      <select
        value={row.severity ?? ''}
        onChange={(e) => onSave(row.slug, { severity: e.target.value })}
        aria-label={`Severity of ${row.sr ?? row.title}`}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="">—</option>
        {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
    </div>
  );
}

function FollowUpInput({ row, today, onSave }: { row: TrackerRow; today: string; onSave: (slug: string, p: SrPatch) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <FollowUpBadge followUp={row.followUp} today={today} />
      <input
        type="date"
        value={row.followUp ?? ''}
        onChange={(e) => onSave(row.slug, { followUp: e.target.value })}
        aria-label={`Next follow-up for ${row.sr ?? row.title}`}
        title="Change the next follow-up"
        className={`${cellSelect} w-7 cursor-pointer !bg-transparent text-transparent [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer`}
      />
    </div>
  );
}

const ago = (d?: number) => (d === undefined ? '—' : d === 0 ? 'today' : d === 1 ? '1 day' : `${d} days`);

function SrTable({ rows, today, sort, setSort, onSave }: {
  rows: TrackerRow[];
  today: string;
  sort: { key: SortKey; desc: boolean };
  setSort: (s: { key: SortKey; desc: boolean }) => void;
  onSave: (slug: string, p: SrPatch) => void;
}) {
  const th = (key: SortKey, label: string, className = '') => (
    <th className={`px-3 py-2 text-left font-medium ${className}`} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : undefined}>
      <button
        type="button"
        onClick={() => setSort(sort.key === key ? { key, desc: !sort.desc } : { key, desc: false })}
        className="inline-flex items-center gap-1 hover:text-blue-600"
      >
        {label}
        {sort.key === key && <span aria-hidden>{sort.desc ? '↓' : '↑'}</span>}
      </button>
    </th>
  );

  return (
    <div className="relative overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <table className="w-full text-sm">
        <thead className="border-b border-gray-200 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          <tr>
            {th('sr', 'SR')}
            {th('customer', 'Customer')}
            {th('product', 'Product', 'hidden md:table-cell')}
            {th('severity', 'Sev')}
            {th('status', 'Status')}
            {th('followUp', 'Next follow-up')}
            {th('age', 'Open', 'hidden lg:table-cell')}
            {th('idle', 'Last update', 'hidden lg:table-cell')}
            <th className="hidden px-3 py-2 text-left font-medium xl:table-cell">Escalation</th>
            <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {rows.map((r) => {
            const fu = followUpState(r.followUp, today);
            const urgent = isActiveStatus(r.status) && (fu === 'overdue' || fu === 'today');
            return (
              <tr key={r.slug} className={urgent ? (fu === 'overdue' ? 'bg-red-50/60 dark:bg-red-950/20' : 'bg-amber-50/60 dark:bg-amber-950/20') : ''}>
                <td className="max-w-64 px-3 py-2">
                  <Link href={`/kb/${r.slug}`} className="font-medium hover:text-blue-600">{r.sr ?? r.title}</Link>
                  {r.sr && r.title.replace(/^\s*SR\s*#?\s*/i, '') !== r.sr && <div className="truncate text-xs text-gray-500 dark:text-gray-400" title={r.title}>{r.title}</div>}
                </td>
                <td className="px-3 py-2">{r.customer ?? <span className="text-gray-400">—</span>}</td>
                <td className="hidden px-3 py-2 md:table-cell">
                  {r.product ?? <span className="text-gray-400">—</span>}
                  {r.version && <span className="text-xs text-gray-500"> {r.version}</span>}
                </td>
                <td className="px-3 py-2"><SeveritySelect row={r} onSave={onSave} /></td>
                <td className="px-3 py-2"><StatusSelect row={r} onSave={onSave} /></td>
                <td className="px-3 py-2"><FollowUpInput row={r} today={today} onSave={onSave} /></td>
                <td className="hidden whitespace-nowrap px-3 py-2 tabular-nums text-gray-600 lg:table-cell dark:text-gray-300">{ago(r.ageDays)}</td>
                <td className={`hidden whitespace-nowrap px-3 py-2 tabular-nums lg:table-cell ${isActiveStatus(r.status) && (r.idleDays ?? 0) >= 3 ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-gray-600 dark:text-gray-300'}`}>
                  {r.idleDays === 0 ? 'today' : `${ago(r.idleDays)} ago`}
                </td>
                <td className="hidden max-w-48 truncate px-3 py-2 xl:table-cell">
                  {r.escalation ? (/^https?:\/\//i.test(r.escalation)
                    ? <a href={r.escalation} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline dark:text-blue-400" title={r.escalation}>Link</a>
                    : <span title={r.escalation}>{r.escalation}</span>) : <span className="text-gray-400">—</span>}
                </td>
                <td className="px-2 py-2 text-right">
                  <SrLogUpdate slug={r.slug} status={r.status} severity={r.severity} followUp={r.followUp} variant="icon" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Board({ rows, today, onSave }: { rows: TrackerRow[]; today: string; onSave: (slug: string, p: SrPatch) => void }) {
  const [showDone, setShowDone] = useState(false);
  const columns = SR_STATUSES.filter((s) => s.active || showDone);

  return (
    <div className="space-y-2">
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((col) => {
          const items = rows.filter((r) => r.status === col.value);
          return (
            <section key={col.value} className="flex w-64 shrink-0 flex-col rounded-xl border border-gray-200 bg-gray-100/60 dark:border-gray-800 dark:bg-gray-900/60" aria-label={col.label}>
              <h2 className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
                <StatusBadge status={col.value} />
                <span className="text-xs tabular-nums text-gray-500">{items.length}</span>
              </h2>
              <div className="flex-1 space-y-2 px-2 pb-2">
                {items.length === 0 && <p className="px-1 py-2 text-xs text-gray-400">None</p>}
                {items.map((r) => (
                  <article key={r.slug} className="space-y-1.5 rounded-lg border border-gray-200 bg-white p-2.5 shadow-sm dark:border-gray-700 dark:bg-gray-950">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/kb/${r.slug}`} className="min-w-0 truncate text-sm font-medium hover:text-blue-600" title={r.title}>{r.sr ?? r.title}</Link>
                      <SeverityBadge severity={r.severity} short />
                    </div>
                    {(r.customer || r.product) && (
                      <p className="truncate text-xs text-gray-500 dark:text-gray-400">{[r.customer, r.product].filter(Boolean).join(' · ')}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <FollowUpBadge followUp={r.followUp} today={today} quiet />
                      <div className="ml-auto flex min-w-0 items-center">
                        <select
                          value={r.status}
                          onChange={(e) => onSave(r.slug, { status: e.target.value })}
                          aria-label={`Move ${r.sr ?? r.title} to`}
                          className={cellSelect}
                        >
                          {SR_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                        </select>
                        <SrLogUpdate slug={r.slug} status={r.status} severity={r.severity} followUp={r.followUp} variant="icon" />
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <button type="button" onClick={() => setShowDone(!showDone)} className="text-xs text-gray-500 hover:text-blue-600">
        {showDone ? 'Hide Resolved and Closed' : `Show Resolved and Closed (${rows.filter((r) => !isActiveStatus(r.status)).length})`}
      </button>
    </div>
  );
}
