import Link from 'next/link';
import KBShell from '@/components/kb-shell';
import NoteCardList from '@/components/note-card-list';
import { getAllNotes } from '@/lib/notes';
import { loadNoteCards } from '@/lib/note-cards';
import { safeDecode } from '@/lib/safe-decode';

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }) {
  return { title: `#${safeDecode((await params).tag)}` };
}

export default async function TagPage({ params }: { params: Promise<{ tag: string }> }) {
  const tag = safeDecode((await params).tag);
  const notes = (await getAllNotes()).filter((n) => n.tags.some((t) => t.toLowerCase() === tag.toLowerCase()));
  const cards = await loadNoteCards(notes);

  return (
    <KBShell showToc={false}>
      <div className="space-y-6">
        <div className="border-b border-gray-200 pb-4 dark:border-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            <Link href="/tags" className="hover:underline">Tags</Link>
          </p>
          <h1 className="mt-1 text-3xl font-bold">#{tag}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {notes.length} note{notes.length !== 1 ? 's' : ''} ·{' '}
            <Link href={`/views?tags=${encodeURIComponent(tag)}`} className="text-blue-600 hover:underline dark:text-blue-400">Filter further in Views</Link>
          </p>
        </div>
        {cards.length ? <NoteCardList cards={cards} layout="grid" /> : <p className="text-gray-500">No notes have this tag.</p>}
      </div>
    </KBShell>
  );
}
