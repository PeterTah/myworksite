import { revalidatePath } from 'next/cache';
import { BUILTIN_KB_ROOT } from './builtin';
import { publish } from '../live';

/**
 * After a change made through Local Folders to the Knowledge Base folder: refresh the KB
 * pages and tell open windows which notes changed.
 */
export async function afterKbChange(rootId: string, rels: string[] = [], action: 'saved' | 'deleted' | 'created' = 'saved'): Promise<void> {
  if (rootId !== BUILTIN_KB_ROOT) return;
  revalidatePath('/', 'layout');
  for (const rel of rels) {
    const m = rel.match(/^([\w-]+)\.md$/);
    if (m) publish({ type: 'note', slug: m[1], action, at: Date.now() });
  }
}
