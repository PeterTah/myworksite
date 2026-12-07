'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import NoteEditor, { type NoteDraft, type NotePrefill } from '@/components/note-editor';
import { createNoteAction } from '@/app/actions';
import { isServiceRequest } from '@/lib/sr-template';

/**
 * New note. Query parameters pre-fill it:
 *   ?title=          (e.g. from a [[link]] to a note that doesn't exist yet)
 *   ?template=<id>   start from a template
 *   ?category= &subcategory=
 *   ?promote=<slug>  runbook draft built from a case note
 */
function NewNote() {
  const router = useRouter();
  const params = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [prefill, setPrefill] = useState<NotePrefill | null>(null);
  const [error, setError] = useState('');

  const title = params.get('title') ?? '';
  const template = params.get('template');
  const promote = params.get('promote');
  const category = params.get('category') ?? '';
  const subcategory = params.get('subcategory') ?? '';

  useEffect(() => {
    const base: NotePrefill = { title, category, subcategory, status: isServiceRequest(category) ? 'open' : undefined };
    const source = promote
      ? fetch(`/api/promote/${encodeURIComponent(promote)}`)
      : template
        ? fetch(`/api/templates/${encodeURIComponent(template)}?title=${encodeURIComponent(title)}`)
        : null;
    if (!source) {
      Promise.resolve().then(() => setPrefill(base));
      return;
    }
    source
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        setPrefill({
          ...base,
          title: d.title || title,
          description: d.description ?? '',
          category: category || d.category || '',
          subcategory: subcategory || d.subcategory || '',
          tags: d.tags ?? [],
          content: d.content ?? '',
          // New cases start as open so they appear under "Open cases"
          status: !promote && isServiceRequest(category || d.category || '') ? 'open' : undefined,
        });
      })
      .catch(() => setPrefill(base));
  }, [title, template, promote, category, subcategory]);

  const handleSave = async (note: NoteDraft) => {
    setIsSubmitting(true);
    const result = await createNoteAction(note);
    if (result.success && result.note) {
      router.push(`/kb/${result.note.slug}`);
    } else {
      alert(result.error || 'Failed to create note');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{promote ? 'New runbook from case' : 'Create New Note'}</h1>
        <p className="text-gray-500 mt-2">
          {promote
            ? 'Drafted from the case: symptoms, environment, cause, fix and references. Customer details are masked. Review it, then create.'
            : 'Add a new article to your knowledge base'}
        </p>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      {prefill ? (
        <NoteEditor prefill={prefill} onSave={handleSave} onCancel={() => router.back()} isSubmitting={isSubmitting} />
      ) : (
        <div className="py-10 text-center text-gray-500">Loading…</div>
      )}
    </div>
  );
}

export default function NewNotePage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-gray-500">Loading…</div>}>
      <NewNote />
    </Suspense>
  );
}
