// Browser-side wrappers around the /api/fs routes.
import type { DirListing, FileContent, MappedRoot, SearchHit } from './types';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const fsApi = {
  roots: () => call<{ roots: MappedRoot[] }>('/api/fs/mappings').then((r) => r.roots),
  map: (path: string) => call<{ root: MappedRoot; roots: MappedRoot[] }>('/api/fs/mappings', { method: 'POST', body: JSON.stringify({ path }) }),
  unmap: (id: string) => call<{ roots: MappedRoot[] }>('/api/fs/mappings', { method: 'DELETE', body: JSON.stringify({ id }) }).then((r) => r.roots),
  relabel: (id: string, name: string) =>
    call<{ roots: MappedRoot[] }>('/api/fs/mappings', { method: 'PATCH', body: JSON.stringify({ id, name }) }).then((r) => r.roots),
  pick: () => call<{ path: string | null }>('/api/fs/pick', { method: 'POST', body: '{}' }).then((r) => r.path),

  list: (root: string, path: string) => call<DirListing>(`/api/fs/list?${q({ root, path })}`),
  readText: (root: string, path: string) => call<FileContent>(`/api/fs/file?${q({ root, path, format: 'text' })}`),
  readDocx: (root: string, path: string) => call<{ html: string; mtime: number }>(`/api/fs/file?${q({ root, path, format: 'html' })}`),
  rawUrl: (root: string, path: string, v?: number) => `/api/fs/file?${q({ root, path, ...(v ? { v: String(v) } : {}) })}`,
  write: (root: string, path: string, content: string, expectedMtime?: number, keepalive = false) =>
    call<{ mtime: number }>('/api/fs/file', { method: 'PUT', keepalive, body: JSON.stringify({ root, path, content, expectedMtime }) }),

  create: (root: string, dir: string, name: string, isDir: boolean) =>
    call<{ path: string }>('/api/fs/ops', { method: 'POST', body: JSON.stringify({ op: 'create', root, dir, name, isDir }) }).then((r) => r.path),
  rename: (root: string, path: string, name: string) =>
    call<{ path: string }>('/api/fs/ops', { method: 'POST', body: JSON.stringify({ op: 'rename', root, path, name }) }).then((r) => r.path),
  remove: (root: string, paths: string[]) => call('/api/fs/ops', { method: 'POST', body: JSON.stringify({ op: 'delete', root, paths }) }),

  /** Saves an image next to a note (in `<dir>/assets/`) and returns its path in the root */
  saveImage: (root: string, dir: string, name: string, data: string) =>
    call<{ path: string }>('/api/fs/ops', { method: 'POST', body: JSON.stringify({ op: 'image', root, dir, name, data }) }).then((r) => r.path),

  search: (text: string) => call<{ hits: SearchHit[]; truncated: boolean }>(`/api/fs/search?${q({ q: text })}`),
};
