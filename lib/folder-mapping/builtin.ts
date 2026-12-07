/** Id of the always-present "Knowledge Base" folder (the app's own notes/ folder) in Local Folders */
export const BUILTIN_KB_ROOT = 'kb';


/** Version-history key of a file; notes in the Knowledge Base folder share the note editor's history */
export function historyKeyFor(rootId: string, rel: string): string {
  return rootId === BUILTIN_KB_ROOT && /^[\w-]+\.md$/.test(rel) ? `kb:${rel.slice(0, -3)}` : `fs:${rootId}:${rel}`;
}
