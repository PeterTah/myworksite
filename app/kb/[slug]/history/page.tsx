import Breadcrumb from '@/components/breadcrumb';
import { notFound } from 'next/navigation';
import { getNoteBySlug } from '@/lib/notes';
import NoteHistory from './note-history';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const note = await getNoteBySlug((await params).slug);
  return { title: `History: ${note?.title ?? 'note'}` };
}

export default async function NoteHistoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const note = await getNoteBySlug(slug);
  if (!note) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Breadcrumb category={note.category} subcategory={note.subcategory} current={note.title} currentHref={`/kb/${slug}`} />
        <h1 className="mt-2 text-3xl font-bold">History: {note.title}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Every save keeps the previous version. Pick one to see what changed, or restore it.</p>
      </div>
      <NoteHistory slug={slug} />
    </div>
  );
}
