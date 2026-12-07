import { NextResponse } from 'next/server';
import { FsError } from './FolderMappingService';

/**
 * The /api/fs routes read and write files on this computer, so they only answer
 * requests made from this machine's browser:
 *  - the request must come from loopback (set FOLDER_MAPPING_ALLOW_REMOTE=1 to allow
 *    other machines on your network — they then get full access to mapped folders);
 *  - write requests must be same-origin, so other websites can't trigger them (CSRF).
 *
 * Note: the loopback check relies on the address Next.js records for the request, and
 * is a safeguard against casual LAN access, not a substitute for a firewall.
 */

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+|localhost)$/i;

function hostname(hostHeader: string | null): string {
  if (!hostHeader) return '';
  return hostHeader.startsWith('[') ? hostHeader.slice(1, hostHeader.indexOf(']')) : hostHeader.split(':')[0];
}

/** True when the request comes from this computer (or remote access to local folders is enabled) */
export function isLocalRequest(request: Request): boolean {
  if (process.env.FOLDER_MAPPING_ALLOW_REMOTE === '1') return true;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()) ?? [];
  const host = hostname(request.headers.get('host'));
  // Every hop must be loopback, and the Host must be a loopback name (blocks DNS rebinding)
  return !forwarded.some((ip) => ip && !LOOPBACK.test(ip)) && !(host && !LOOPBACK.test(host));
}

/** Blocks writes coming from other websites (CSRF) and non-JSON bodies */
export function writeCheck(request: Request): NextResponse | null {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  const crossSite = site ? site !== 'same-origin' && site !== 'none' : origin ? new URL(origin).host !== host : false;
  if (crossSite) return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 });
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ error: 'Expected JSON' }, { status: 415 });
  }
  return null;
}

export function guard(request: Request, { write = false } = {}): NextResponse | null {
  if (!isLocalRequest(request)) {
    return NextResponse.json(
      { error: 'Local folders are only available from this computer (open the app at http://localhost).' },
      { status: 403 },
    );
  }
  return write ? writeCheck(request) : null;
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof FsError) return NextResponse.json({ error: e.message }, { status: e.status });
  const err = e as NodeJS.ErrnoException;
  const status = err?.code === 'ENOENT' ? 404 : err?.code === 'EACCES' || err?.code === 'EPERM' ? 403 : 500;
  return NextResponse.json({ error: err?.message ?? 'Unexpected error' }, { status });
}
