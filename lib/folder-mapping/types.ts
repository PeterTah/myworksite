// Types shared by the folder-mapping server code and the client UI.

export interface MappedRoot {
  id: string;
  /** Display name (the folder's own name) */
  name: string;
  /** Absolute path on the machine running the Next.js server */
  path: string;
  addedAt: number;
  /** False when the folder has been deleted or the drive is unavailable */
  exists?: boolean;
  /** The app's own Knowledge Base folder: always mapped, can't be removed or renamed */
  builtin?: boolean;
}

export interface FolderEntry {
  name: string;
  /** Path relative to the mapped root, always with forward slashes ("" = root) */
  rel: string;
  hasChildren: boolean;
}

export interface FileEntry {
  name: string;
  rel: string;
  ext: string;
  size: number;
  mtime: number;
}

export interface DirListing {
  rootId: string;
  rel: string;
  folders: FolderEntry[];
  files: FileEntry[];
}

export interface SearchHit {
  rootId: string;
  rel: string;
  name: string;
  isDir: boolean;
}

/** One coalesced filesystem change, pushed to the browser over SSE */
export interface ChangeEvent {
  rootId: string;
  /** Folders whose direct contents changed */
  dirs: string[];
  /** Files whose contents (or existence) changed */
  files: string[];
  /** The mapped root itself disappeared */
  rootMissing?: boolean;
}

export interface FileContent {
  content: string;
  mtime: number;
  size: number;
}

/** Address of a file or folder inside a mapped root */
export interface NodeRef {
  rootId: string;
  rel: string;
}

export const nodeKey = (rootId: string, rel: string) => `${rootId}:${rel}`;

export function parentRel(rel: string): string {
  const i = rel.lastIndexOf('/');
  return i === -1 ? '' : rel.slice(0, i);
}

export function baseName(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1);
}

export function joinRel(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}
