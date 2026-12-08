import { getAllNotes } from './notes';
import { compareSrRows, followUpState, isActiveStatus, isSR, localDate, toSrRow, type SrRow } from './sr';

/** Every SR note as a tracker row, most urgent first */
export async function getSrRows(today = localDate()): Promise<SrRow[]> {
  return (await getAllNotes())
    .filter(isSR)
    .map(toSrRow)
    .sort((a, b) => compareSrRows(a, b, today));
}

/** What the sidebar's Service Requests menu shows */
export interface SrMenu {
  /** Active SRs whose follow-up is overdue or due today, most urgent first */
  due: SrRow[];
  /** How many are due in all (the list above is cut to a few) */
  dueCount: number;
  active: number;
  total: number;
  today: string;
}

export async function getSrMenu(limit = 6): Promise<SrMenu> {
  const today = localDate();
  const rows = await getSrRows(today);
  const active = rows.filter((r) => isActiveStatus(r.status));
  const due = active.filter((r) => {
    const s = followUpState(r.followUp, today);
    return s === 'overdue' || s === 'today';
  });
  return { due: due.slice(0, limit), dueCount: due.length, active: active.length, total: rows.length, today };
}
