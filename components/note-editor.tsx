'use client';

import { useEffect, useRef, useState } from 'react';
import RichTextEditor from '@/components/rich-text-editor';
import MicButton from '@/components/mic-button';
import { appendSpoken } from '@/lib/speech/use-dictation';
import { editorHtmlToMarkdown, markdownToEditorHtml } from '@/lib/folder-mapping/note-format';
import { isServiceRequest } from '@/lib/sr-template';
import { SEVERITIES, SR_STATUSES, normalizeStatus } from '@/lib/sr';
import type { CaseFields, Note } from '@/lib/notes';

export type NoteDraft = Omit<Note, 'slug'> & { slug?: string };

/** Starting values for a new note (from a template, a [[link]] or a promoted case) */
export interface NotePrefill extends CaseFields {
  title?: string;
  description?: string;
  category?: string;
  subcategory?: string;
  tags?: string[];
  /** Markdown */
  content?: string;
}

interface NoteEditorProps {
  note?: Note;
  prefill?: NotePrefill;
  onSave: (note: NoteDraft) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
  /** Shown above the form, e.g. a save conflict */
  banner?: React.ReactNode;
}

const CASE_INPUTS: { key: keyof CaseFields; label: string; placeholder: string }[] = [
  { key: 'sr', label: 'SR number', placeholder: 'e.g. 23455678' },
  { key: 'customer', label: 'Customer', placeholder: 'Company name' },
  { key: 'product', label: 'Product', placeholder: 'e.g. VxRail, vSAN, vCenter' },
  { key: 'version', label: 'Version', placeholder: 'e.g. 8.0 U3c' },
];

const STATUSES = [{ value: '', label: '—' }, ...SR_STATUSES.map(({ value, label }) => ({ value, label }))];
const smallInput = 'w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-md px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const smallLabel = 'block text-xs font-medium mb-1 text-gray-600 dark:text-gray-300';

// Runs again in the browser on hydration; the server render has no DOM to convert with
const toHtml = (note?: { content?: string; contentType?: string }) =>
  !note?.content || typeof document === 'undefined' ? '' : note.contentType === 'html' ? note.content : markdownToEditorHtml(note.content).html;

const inputCls = 'w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function NoteEditor({ note, prefill, onSave, onCancel, isSubmitting = false, banner }: NoteEditorProps) {
  const start = note ?? prefill;
  const [title, setTitle] = useState(start?.title || '');
  const [description, setDescription] = useState(start?.description || '');
  const [category, setCategory] = useState(start?.category || '');
  const [subcategory, setSubcategory] = useState(start?.subcategory || '');
  const [tags, setTags] = useState<string[]>(start?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [caseFields, setCaseFields] = useState<CaseFields>(() => ({
    sr: start?.sr ?? '',
    customer: start?.customer ?? '',
    product: start?.product ?? '',
    version: start?.version ?? '',
    // New SR notes start as New
    status: normalizeStatus(start?.status) ?? (!note && isServiceRequest(start?.category ?? '') ? 'new' : ''),
    resolution: start?.resolution ?? '',
    severity: start?.severity ?? '',
    followUp: start?.followUp ?? '',
    escalation: start?.escalation ?? '',
  }));
  const [showCase, setShowCase] = useState(() => Object.values(caseFields).some(Boolean));
  // Converted once; the editor owns the content after that
  const [contentHtml, setContentHtml] = useState(() => toHtml(note ?? (prefill ? { content: prefill.content, contentType: 'markdown' } : undefined)));
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const formRef = useRef<HTMLFormElement>(null);

  const isCase = isServiceRequest(category) || showCase;

  // Template picker for new notes
  useEffect(() => {
    if (note) return;
    fetch('/api/palette')
      .then((r) => r.json())
      .then((d) => setTemplates(d.templates ?? []))
      .catch(() => {});
  }, [note]);

  // Ctrl/Cmd+S saves
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const applyTemplate = async (id: string) => {
    if (!id) return;
    const hasText = contentHtml.replace(/<[^>]+>/g, '').trim() !== '';
    if (hasText && !confirm('Replace the current content with this template?')) return;
    const t = await fetch(`/api/templates/${encodeURIComponent(id)}?title=${encodeURIComponent(title)}`).then((r) => r.json());
    if (t.error) return alert(t.error);
    if (t.title && !title.trim()) setTitle(t.title);
    if (t.category && !category) setCategory(t.category);
    if (t.subcategory && !subcategory) setSubcategory(t.subcategory);
    if (t.tags?.length) setTags((prev) => [...new Set([...prev, ...t.tags])]);
    setContentHtml(markdownToEditorHtml(t.content).html);
  };

  const handleAddTag = () => {
    const t = tagInput.trim().replace(/,$/, '');
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields: CaseFields = {};
    if (isCase) for (const [k, v] of Object.entries(caseFields)) if (v?.trim()) fields[k as keyof CaseFields] = v.trim();
    await onSave({
      title,
      description,
      category,
      subcategory,
      tags,
      ...fields,
      // Notes are stored as Markdown so they stay readable in any editor
      content: editorHtmlToMarkdown(contentHtml),
      contentType: 'markdown',
      slug: note?.slug,
    });
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="panel space-y-6 p-4 md:p-6">
      {banner}

      {!note && templates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 p-3">
          <label htmlFor="template" className="text-sm font-medium">Start from a template</label>
          <select id="template" defaultValue="" onChange={(e) => void applyTemplate(e.target.value)} className="h-9 px-2 text-sm rounded border dark:border-gray-600 bg-white dark:bg-gray-900">
            <option value="">Blank note</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <a href="/templates" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">Manage templates</a>
        </div>
      )}

      <div>
        <label htmlFor="title" className="block text-sm font-medium mb-2">Title</label>
        <div className="relative">
          <input id="title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputCls} pr-12`} required autoFocus={!note} />
          <MicButton label="the title" className="absolute right-2 top-1/2 -translate-y-1/2" onText={(t) => setTitle((v) => appendSpoken(v, t))} />
        </div>
      </div>

      <div>
        <label htmlFor="description" className="block text-sm font-medium mb-2">
          Description <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <div className="relative">
          <input id="description" type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={`${inputCls} pr-12`} />
          <MicButton label="the description" className="absolute right-2 top-1/2 -translate-y-1/2" onText={(t) => setDescription((v) => appendSpoken(v, t))} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="category" className="block text-sm font-medium mb-2">Category</label>
          <input id="category" type="text" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} placeholder="e.g., VMware, Linux, Azure" required />
        </div>
        <div>
          <label htmlFor="subcategory" className="block text-sm font-medium mb-2">
            Sub-category <span className="font-normal text-gray-500">(optional)</span>
          </label>
          <input id="subcategory" type="text" value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className={inputCls} placeholder="e.g., vSAN, NSX" maxLength={60} />
        </div>
      </div>

      <div>
        <label htmlFor="tags" className="block text-sm font-medium mb-2">Tags</label>
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              id="tags"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), handleAddTag())}
              className={`flex-1 ${inputCls}`}
              placeholder="Add a tag and press Enter"
            />
            <button type="button" onClick={handleAddTag} className="px-4 py-2 text-sm font-medium bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600">
              Add
            </button>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full text-sm">
                  {tag}
                  <button type="button" onClick={() => setTags(tags.filter((t) => t !== tag))} className="hover:text-blue-600" aria-label={`Remove tag ${tag}`}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Case details: structured fields that Views can filter on */}
      {isCase ? (
        <fieldset className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <legend className="px-1 text-sm font-semibold">Case details</legend>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
            {CASE_INPUTS.map((f) => (
              <div key={f.key}>
                <label htmlFor={`case-${f.key}`} className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-300">{f.label}</label>
                <input
                  id={`case-${f.key}`}
                  value={caseFields[f.key] ?? ''}
                  onChange={(e) => setCaseFields({ ...caseFields, [f.key]: e.target.value })}
                  placeholder={f.placeholder}
                  className="w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-md px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ))}
            <div>
              <label htmlFor="case-status" className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-300">Status</label>
              <select
                id="case-status"
                value={caseFields.status ?? ''}
                onChange={(e) => setCaseFields({ ...caseFields, status: e.target.value })}
                className="w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-md px-2 py-2 text-sm"
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="case-severity" className={smallLabel}>Severity</label>
              <select
                id="case-severity"
                value={caseFields.severity ?? ''}
                onChange={(e) => setCaseFields({ ...caseFields, severity: e.target.value })}
                className={smallInput}
              >
                <option value="">—</option>
                {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="case-followup" className={smallLabel}>Next follow-up</label>
              <input
                id="case-followup"
                type="date"
                value={caseFields.followUp ?? ''}
                onChange={(e) => setCaseFields({ ...caseFields, followUp: e.target.value })}
                className={smallInput}
              />
            </div>
            <div>
              <label htmlFor="case-escalation" className={smallLabel}>Escalation / bug ref</label>
              <input
                id="case-escalation"
                value={caseFields.escalation ?? ''}
                onChange={(e) => setCaseFields({ ...caseFields, escalation: e.target.value })}
                placeholder="Engineering ticket, JIRA or vendor case (or a link)"
                className={smallInput}
              />
            </div>
          </div>
          <div className="mt-3">
            <label htmlFor="case-resolution" className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-300">Resolution (one line, used when promoting to a runbook)</label>
            <input
              id="case-resolution"
              value={caseFields.resolution ?? ''}
              onChange={(e) => setCaseFields({ ...caseFields, resolution: e.target.value })}
              placeholder="What fixed it"
              className="w-full border dark:border-gray-700 bg-white dark:bg-gray-900 rounded-md px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </fieldset>
      ) : (
        <button type="button" onClick={() => setShowCase(true)} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
          + Add case details (SR number, customer, product, status)
        </button>
      )}

      <div>
        <label className="block text-sm font-medium mb-2">
          Content <span className="font-normal text-gray-500">— type [[ to link another note · Ctrl+S saves</span>
        </label>
        <RichTextEditor content={contentHtml} onChange={setContentHtml} placeholder="Start writing your note..." />
      </div>

      <div className="flex gap-3">
        <button type="submit" disabled={isSubmitting} className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed">
          {isSubmitting ? 'Saving...' : note ? 'Update Note' : 'Create Note'}
        </button>
        <button type="button" onClick={onCancel} className="px-6 py-2 border dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800">
          Cancel
        </button>
      </div>
    </form>
  );
}
