'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import NoteEditor, { type NoteDraft } from '@/components/note-editor';
import { updateNoteAction, deleteNoteAction } from '@/app/actions';
import { useLive } from '@/lib/use-live';
import type { Note } from '@/lib/notes';

export default function EditNotePage() {
  const router = useRouter();
  const params = useParams();
  const slug = params.slug as string;
  const [note, setNote] = useState<Note | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [conflict, setConflict] = useState<NoteDraft | null>(null);
  const [savedElsewhere, setSavedElsewhere] = useState(false);

  // Presence: other windows/devices with this note open, and live notice of their saves
  const others = useLive(`kb:${slug}`, 'edit', (e) => {
    if (e.slug === slug && e.action === 'saved' && !isSubmitting) setSavedElsewhere(true);
  });

  useEffect(() => {
    async function loadNote() {
      try {
        const response = await fetch(`/api/notes/${slug}`);
        if (response.ok) {
          setNote(await response.json());
        } else {
          alert('Note not found');
          router.push('/');
        }
      } catch (error) {
        console.error('Error loading note:', error);
        alert('Failed to load note');
        router.push('/');
      } finally {
        setIsLoading(false);
      }
    }
    loadNote();
  }, [slug, router]);

  const save = async (draft: NoteDraft, force = false) => {
    if (!note) return;
    setIsSubmitting(true);
    const result = await updateNoteAction(note.slug, draft, force ? undefined : note.updatedAt);
    if (result.success) {
      router.push(`/kb/${note.slug}`);
      return;
    }
    setIsSubmitting(false);
    if ('conflict' in result && result.conflict) setConflict(draft);
    else alert(result.error || 'Failed to update note');
  };

  const handleDelete = async () => {
    if (!note) return;
    if (confirm('Move this note to the trash? You can restore it from Trash for 30 days.')) {
      const result = await deleteNoteAction(note.slug);
      if (result.success) router.push('/');
      else alert(result.error || 'Failed to delete note');
    }
  };

  if (isLoading) return <div className="text-center py-10">Loading...</div>;
  if (!note) return <div className="text-center py-10">Note not found</div>;

  const banner = (
    <>
      {others.editors > 0 && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 px-4 py-2 text-sm">
          This note is also open for editing in {others.editors === 1 ? 'another window' : `${others.editors} other windows`}. Whoever saves second will be warned.
        </div>
      )}
      {(savedElsewhere || conflict) && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40 px-4 py-3 text-sm space-y-2">
          <p>
            {conflict ? 'Not saved: ' : ''}this note was saved in another window or device after you opened it.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={`/kb/${note.slug}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-md border dark:border-gray-600 bg-white dark:bg-gray-900">
              Open the newer version in a new tab
            </a>
            {conflict && (
              <button type="button" onClick={() => void save(conflict, true)} className="px-3 py-1.5 rounded-md bg-red-600 text-white hover:bg-red-700">
                Save mine anyway (the other version stays in History)
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="w-full mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Edit Note</h1>
          <p className="text-gray-500 mt-2">
            {note.contentType === 'html' ? 'This note will be saved as Markdown (the old HTML stays in History).' : 'Update your knowledge base article'}
          </p>
        </div>
        <a href={`/kb/${note.slug}/history`} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
          View history
        </a>
      </div>

      <NoteEditor note={note} onSave={(d) => save(d)} onCancel={() => router.push(`/kb/${note.slug}`)} isSubmitting={isSubmitting} banner={banner} />

      <div className="pt-4 border-t dark:border-gray-800">
        <button onClick={handleDelete} className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700">
          Move to trash
        </button>
      </div>
    </div>
  );
}
