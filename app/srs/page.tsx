import KBShell from '@/components/kb-shell';
import { getSrRows } from '@/lib/srs';
import { daysBetween, localDate } from '@/lib/sr';
import SrDashboard, { type TrackerRow } from './sr-dashboard';

export const metadata = { title: 'SR tracker' };

const dayOf = (iso?: string) => (iso ? localDate(new Date(iso)) : undefined);

export default async function SrTrackerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const today = localDate();
  // Ages are worked out here, so the page shows the same numbers on the server and in the browser
  const rows: TrackerRow[] = (await getSrRows(today)).map((r) => {
    const opened = dayOf(r.createdAt);
    const touched = dayOf(r.updatedAt ?? r.createdAt);
    return { ...r, ageDays: opened ? daysBetween(opened, today) : undefined, idleDays: touched ? daysBetween(touched, today) : undefined };
  });

  return (
    <KBShell showToc={false}>
      <SrDashboard
        rows={rows}
        today={today}
        initial={{ status: params.status, severity: params.severity, q: params.q, view: params.view === 'board' ? 'board' : 'table' }}
      />
    </KBShell>
  );
}
