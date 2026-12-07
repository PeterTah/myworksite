import Link from 'next/link';
import KBShell from '@/components/kb-shell';
import NoteCardList from '@/components/note-card-list';
import { loadNoteCards } from '@/lib/note-cards';
import { getMeetings } from '@/lib/meetings';

export const metadata = { title: 'Meetings' };

export default async function MeetingsPage() {
  const meetings = await getMeetings();
  const cards = await loadNoteCards(meetings);

  return (
    <KBShell showToc={false}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 pb-4 dark:border-gray-800">
          <div>
            <h1 className="text-3xl font-bold">Meetings</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {meetings.length} meeting{meetings.length !== 1 ? 's' : ''}, newest first. Notes in the Meetings category or tagged #meeting.
            </p>
          </div>
          <Link href="/meetings/new" className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
            </svg>
            Record a meeting
          </Link>
        </div>
        {cards.length ? (
          <NoteCardList cards={cards} layout="grid" />
        ) : (
          <p className="text-gray-500">
            No meetings yet. <Link href="/meetings/new" className="text-blue-600 hover:underline dark:text-blue-400">Record your first meeting</Link> and it will be listed here.
          </p>
        )}
      </div>
    </KBShell>
  );
}
