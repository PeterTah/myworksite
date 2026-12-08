'use server';

import { revalidatePath } from 'next/cache';
import matter from 'gray-matter';
import {
  createNote,
  updateNote,
  deleteNote,
  moveNote,
  getNoteBySlug,
  getAllNotes,
  saveNoteContent,
  NoteConflictError,
  updateCaseFields,
  type CaseFields,
  type Note,
  type NoteInput,
} from '@/lib/notes';
import { SR_STATUS_VALUES, isDate, normalizeSeverity, normalizeStatus } from '@/lib/sr';
import { addCategory, addSubcategory, removeCategory, setCategorySection, validateName } from '@/lib/categories';
import { fillFor, getTemplate } from '@/lib/templates';
import { templateValues } from '@/lib/template-vars';
import { mentionRegex } from '@/lib/wikilinks';

export async function createNoteAction(note: NoteInput) {
  try {
    const newNote = await createNote(note);
    // Notes appear in the home page, sidebar and article pages
    revalidatePath('/', 'layout');
    return { success: true, note: newNote };
  } catch (error) {
    console.error('Error creating note:', error);
    return { success: false, error: 'Failed to create note' };
  }
}

export async function importNoteAction(fileName: string, raw: string) {
  const { data, content } = matter(raw);
  return createNoteAction({
    title: data.title || fileName.replace(/\.md$/, ''),
    description: data.description || '',
    category: data.category || 'Uncategorized',
    tags: data.tags || [],
    content,
    contentType: 'markdown',
  });
}

/**
 * Saves a note. Pass the `updatedAt` the editor loaded to be warned (conflict: true)
 * instead of overwriting a newer save made in another window or device.
 */
export async function updateNoteAction(slug: string, note: Omit<Note, 'slug'>, expectedUpdatedAt?: string) {
  try {
    const updatedNote = await updateNote(slug, note, { expectedUpdatedAt });
    if (!updatedNote) {
      return { success: false, error: 'Note not found' };
    }
    revalidatePath('/', 'layout');
    return { success: true, note: updatedNote };
  } catch (error) {
    if (error instanceof NoteConflictError) return { success: false, conflict: true, error: error.message };
    console.error('Error updating note:', error);
    return { success: false, error: 'Failed to update note' };
  }
}

/** The SR fields the tracker can change; anything else is dropped, bad values are refused */
function cleanSrPatch(patch: SrPatch): { ok: true; fields: CaseFields } | { ok: false; error: string } {
  const fields: CaseFields = {};
  if (patch.status !== undefined) {
    const s = normalizeStatus(patch.status);
    if (s && !SR_STATUS_VALUES.includes(s)) return { ok: false, error: 'Unknown status' };
    fields.status = s ?? '';
  }
  if (patch.severity !== undefined) {
    if (patch.severity && !normalizeSeverity(patch.severity)) return { ok: false, error: 'Severity must be S1 to S4' };
    fields.severity = normalizeSeverity(patch.severity) ?? '';
  }
  if (patch.followUp !== undefined) {
    if (patch.followUp && !isDate(patch.followUp)) return { ok: false, error: 'Follow-up must be a date' };
    fields.followUp = patch.followUp;
  }
  if (patch.escalation !== undefined) fields.escalation = patch.escalation.slice(0, 300);
  return { ok: true, fields };
}

export interface SrPatch {
  status?: string;
  severity?: string;
  followUp?: string;
  escalation?: string;
}

/** Changes an SR's status, severity, follow-up or escalation from the tracker */
export async function updateSrAction(slug: string, patch: SrPatch) {
  const clean = cleanSrPatch(patch);
  if (!clean.ok) return { success: false, error: clean.error };
  try {
    if (!(await updateCaseFields(slug, clean.fields))) return { success: false, error: 'Note not found' };
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error updating SR:', error);
    return { success: false, error: 'Failed to update the SR' };
  }
}

/** Adds a dated case update at the top of the SR note and saves its new status / follow-up in one go */
export async function logSrUpdateAction(slug: string, entryMarkdown: string, patch: SrPatch) {
  if (!entryMarkdown.trim()) return { success: false, error: 'The update is empty' };
  const clean = cleanSrPatch(patch);
  if (!clean.ok) return { success: false, error: clean.error };
  try {
    if (!(await updateCaseFields(slug, clean.fields, { prepend: entryMarkdown }))) return { success: false, error: 'Note not found' };
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error logging SR update:', error);
    return { success: false, error: 'Failed to save the update' };
  }
}

/** Moves the note to the trash, where it can be restored for 30 days */
export async function deleteNoteAction(slug: string) {
  try {
    const deleted = await deleteNote(slug);
    if (!deleted) {
      return { success: false, error: 'Note not found' };
    }
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error deleting note:', error);
    return { success: false, error: 'Failed to delete note' };
  }
}

export async function createCategoryAction(name: string, section?: string) {
  try {
    const category = await addCategory(name, section);
    revalidatePath('/', 'layout');
    return { success: true, category };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to create category' };
  }
}

/** Lists a category under another sidebar section */
export async function moveCategoryToSectionAction(category: string, section: string) {
  try {
    await setCategorySection(category, section);
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to move category' };
  }
}

export async function createSubcategoryAction(category: string, name: string) {
  try {
    const result = await addSubcategory(category, name);
    revalidatePath('/', 'layout');
    return { success: true, ...result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to create sub-category' };
  }
}

export async function deleteCategoryAction(category: string, subcategory?: string) {
  try {
    await removeCategory(category, subcategory);
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to delete' };
  }
}

export async function moveNoteAction(slug: string, category: string, subcategory?: string) {
  try {
    const moved = await moveNote(slug, validateName(category), subcategory ? validateName(subcategory) : undefined);
    if (!moved) {
      return { success: false, error: 'Note not found' };
    }
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to move note' };
  }
}

/** Today's daily note, created from the "Daily note" template the first time. Returns its slug. */
export async function openDailyNoteAction(): Promise<{ slug: string; created: boolean }> {
  const today = templateValues(new Date()).date;
  const slug = `daily-${today}`;
  if (await getNoteBySlug(slug)) return { slug, created: false };
  const t = getTemplate('daily-note');
  const filled = t ? fillFor(t) : { title: today, category: 'Daily Notes', subcategory: '', tags: ['daily'], content: '' };
  await createNote({
    slug,
    title: filled.title || today,
    description: '',
    category: filled.category || 'Daily Notes',
    subcategory: filled.subcategory,
    tags: filled.tags,
    content: filled.content,
    contentType: 'markdown',
  });
  revalidatePath('/', 'layout');
  return { slug, created: true };
}

/** Notes still stored as HTML (older editor format) */
export async function listHtmlNotesAction(): Promise<{ slug: string; title: string }[]> {
  return (await getAllNotes()).filter((n) => n.contentType === 'html').map((n) => ({ slug: n.slug, title: n.title }));
}

/** Stores a note's body as Markdown. The HTML version is kept in the note's history. */
export async function convertNoteToMarkdownAction(slug: string, markdown: string) {
  const ok = await saveNoteContent(slug, markdown, { contentType: 'markdown' });
  revalidatePath('/', 'layout');
  return { success: ok };
}

/** Turns the first plain mention of `title` in another note into a [[link]] */
export async function linkMentionAction(sourceSlug: string, title: string) {
  const note = await getNoteBySlug(sourceSlug);
  if (!note) return { success: false, error: 'Note not found' };
  const re = mentionRegex(title);
  let done = false;
  let content: string;

  if (note.contentType === 'html') {
    // Only replace in text between tags, and never inside an existing link
    let inLink = 0;
    content = note.content
      .split(/(<[^>]+>)/)
      .map((part) => {
        if (part.startsWith('<')) {
          if (/^<a[\s>]/i.test(part)) inLink++;
          else if (/^<\/a>/i.test(part)) inLink = Math.max(0, inLink - 1);
          return part;
        }
        if (done || inLink) return part;
        return part.replace(re, (_m, pre: string, word: string) => {
          done = true;
          return `${pre}[[${title}${word.toLowerCase() === title.toLowerCase() ? '' : `|${word}`}]]`;
        });
      })
      .join('');
  } else {
    content = note.content.replace(re, (_m, pre: string, word: string) => {
      done = true;
      return `${pre}[[${title}${word.toLowerCase() === title.toLowerCase() ? '' : `|${word}`}]]`;
    });
  }
  if (!done) return { success: false, error: 'Mention not found' };
  await saveNoteContent(sourceSlug, content, { touch: true });
  revalidatePath('/', 'layout');
  return { success: true };
}
