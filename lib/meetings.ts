import { getAllNotes, type NoteMetadata } from './notes';

/** Category the meeting recorder saves into */
export const MEETINGS_CATEGORY = 'Meetings';

/** A meeting note: saved by the recorder (Meetings category) or tagged #meeting */
export function isMeeting(n: Pick<NoteMetadata, 'category' | 'tags'>): boolean {
  return n.category.toLowerCase() === MEETINGS_CATEGORY.toLowerCase() || n.tags.some((t) => t.toLowerCase() === 'meeting');
}

const when = (n: NoteMetadata) => n.createdAt || n.updatedAt || '';

/** All meeting notes, newest first */
export async function getMeetings(): Promise<NoteMetadata[]> {
  return (await getAllNotes()).filter(isMeeting).sort((a, b) => when(b).localeCompare(when(a)));
}

/** What the sidebar's Meetings menu shows */
export interface MeetingLink {
  slug: string;
  title: string;
  date: string;
}

export interface MeetingsMenu {
  recent: MeetingLink[];
  total: number;
}

export async function getMeetingsMenu(limit = 5): Promise<MeetingsMenu> {
  const all = await getMeetings();
  return {
    recent: all.slice(0, limit).map((n) => ({ slug: n.slug, title: n.title, date: when(n) })),
    total: all.length,
  };
}
