'use client';

import { useCallback, useState } from 'react';
import RichTextEditor from '@/components/rich-text-editor';
import { fsApi } from '@/lib/folder-mapping/api';
import { editorHtmlToMarkdown, markdownToEditorHtml } from '@/lib/folder-mapping/note-format';
import { parentRel } from '@/lib/folder-mapping/types';

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp' };

/**
 * Rich text (WYSIWYG) editing for a Markdown note in a mapped folder. The note stays a
 * .md file: every change is converted back to Markdown and handed to `onChange`.
 * Images pasted or dropped in are saved to an "assets" folder next to the note.
 *
 * Remount it (via `key`) whenever the note is reloaded from disk.
 */
export default function RichNoteEditor({
  initial,
  rootId,
  fileRel,
  onChange,
}: {
  initial: string;
  rootId: string;
  fileRel: string;
  onChange: (markdown: string) => void;
}) {
  const [doc] = useState(() => markdownToEditorHtml(initial, rootId, fileRel));

  const onHtml = useCallback(
    (html: string) => onChange(editorHtmlToMarkdown(html, rootId, fileRel, doc.frontMatter)),
    [onChange, rootId, fileRel, doc.frontMatter],
  );

  const upload = useCallback(
    async (file: File) => {
      const ext = EXT[file.type] ?? file.name.split('.').pop() ?? 'png';
      // Clipboard screenshots all arrive as "image.png"; give them distinct names
      const name = !file.name || /^image\.\w+$/i.test(file.name) ? `screenshot-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}` : file.name;
      const path = await fsApi.saveImage(rootId, parentRel(fileRel), name, await toBase64(file));
      return fsApi.rawUrl(rootId, path);
    },
    [rootId, fileRel],
  );

  return <RichTextEditor content={doc.html} onChange={onHtml} variant="pane" onUploadImage={upload} placeholder="Start writing…" />;
}
