// Service Request tracking: statuses, severities, follow-ups. Safe to import on the server and in the browser.
import { isServiceRequest } from './sr-template';

export interface SrStatus {
  value: string;
  label: string;
  /** Badge colours (light + dark) */
  className: string;
  active: boolean;
}

/** The support workflow, in order */
export const SR_STATUSES: SrStatus[] = [
  { value: 'new', label: 'New', className: 'bg-blue-50 text-blue-700 dark:bg-blue-900/50 dark:text-blue-200', active: true },
  { value: 'investigating', label: 'Investigating', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200', active: true },
  { value: 'waiting-customer', label: 'Waiting on customer', className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-200', active: true },
  { value: 'waiting-engineering', label: 'Waiting on engineering', className: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/50 dark:text-fuchsia-200', active: true },
  { value: 'monitoring', label: 'Monitoring', className: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200', active: true },
  { value: 'resolved', label: 'Resolved', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200', active: false },
  { value: 'closed', label: 'Closed', className: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200', active: false },
];

export const SR_STATUS_VALUES = SR_STATUSES.map((s) => s.value);
export const ACTIVE_STATUSES = SR_STATUSES.filter((s) => s.active).map((s) => s.value);

/** Older notes used open / waiting; they map onto the support workflow */
const LEGACY: Record<string, string> = { open: 'investigating', waiting: 'waiting-customer' };

export function normalizeStatus(status?: string): string | undefined {
  const s = status?.trim().toLowerCase();
  if (!s) return undefined;
  return LEGACY[s] ?? s;
}

export function statusInfo(status?: string): SrStatus | undefined {
  const s = normalizeStatus(status);
  return SR_STATUSES.find((x) => x.value === s);
}

export const SEVERITIES = [
  { value: 'S1', label: 'S1 Critical', className: 'bg-red-600 text-white' },
  { value: 'S2', label: 'S2 High', className: 'bg-orange-500 text-white' },
  { value: 'S3', label: 'S3 Medium', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200' },
  { value: 'S4', label: 'S4 Low', className: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200' },
];

export function normalizeSeverity(s?: string): string | undefined {
  const m = /^\s*s?\s*([1-4])/i.exec(s ?? '');
  return m ? `S${m[1]}` : undefined;
}

/** Fields an SR check needs */
interface SrLike {
  title: string;
  category: string;
  sr?: string;
  status?: string;
}

/** A Service Request note: filed under "Service Request", or carrying an SR number */
export function isSR(n: SrLike): boolean {
  return isServiceRequest(n.category) || !!n.sr?.trim();
}

/** The SR number: the field, or the title when it is just a number (how SR notes are usually named) */
export function srNumber(n: SrLike): string | undefined {
  if (n.sr?.trim()) return n.sr.trim();
  const m = /^\s*(?:SR\s*#?\s*)?(\d{5,})\s*$/i.exec(n.title);
  return m?.[1];
}

/** Status shown for an SR; an SR note without one is New */
export function effectiveStatus(n: SrLike): string {
  return normalizeStatus(n.status) ?? 'new';
}

export const isActiveStatus = (status: string) => ACTIVE_STATUSES.includes(status);

/** Today's date as YYYY-MM-DD in local time */
export function localDate(d: Date = new Date()): string {
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

export const isDate = (s?: string): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export type FollowUpState = 'overdue' | 'today' | 'upcoming' | 'none';

export function followUpState(followUp: string | undefined, today: string): FollowUpState {
  if (!isDate(followUp)) return 'none';
  if (followUp < today) return 'overdue';
  if (followUp === today) return 'today';
  return 'upcoming';
}

/** Whole days between two YYYY-MM-DD dates (b - a) */
export function daysBetween(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** One SR as the dashboard, home page and sidebar show it */
export interface SrRow {
  slug: string;
  title: string;
  sr?: string;
  customer?: string;
  product?: string;
  version?: string;
  severity?: string;
  status: string;
  followUp?: string;
  escalation?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function toSrRow(n: SrLike & { slug: string; customer?: string; product?: string; version?: string; severity?: string; followUp?: string; escalation?: string; createdAt?: string; updatedAt?: string }): SrRow {
  return {
    slug: n.slug,
    title: n.title,
    sr: srNumber(n),
    customer: n.customer,
    product: n.product,
    version: n.version,
    severity: normalizeSeverity(n.severity),
    status: effectiveStatus(n),
    followUp: isDate(n.followUp) ? n.followUp : undefined,
    escalation: n.escalation,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

const sevRank = (s?: string) => (s ? Number(s.slice(1)) : 5);
const fuRank = { overdue: 0, today: 1, upcoming: 2, none: 3 } as const;

/** Attention order: overdue, due today, then severity, then the longest-untouched */
export function compareSrRows(a: SrRow, b: SrRow, today: string): number {
  return (
    fuRank[followUpState(a.followUp, today)] - fuRank[followUpState(b.followUp, today)]
    || (a.followUp && b.followUp ? a.followUp.localeCompare(b.followUp) : 0)
    || sevRank(a.severity) - sevRank(b.severity)
    || (a.updatedAt ?? '').localeCompare(b.updatedAt ?? '')
  );
}
