import { liveBus, publish, type LiveEvent } from '@/lib/live';

export const dynamic = 'force-dynamic';

/**
 * Live updates for open windows (this one, other tabs, other devices on your network):
 *   - every note save/create/delete, so pages and the sidebar can refresh;
 *   - who else has the same note open, and whether they are editing it.
 *
 *   /api/live?doc=kb:<slug>&mode=view|edit&client=<random id>
 */

type Presence = Map<string, Map<string, 'view' | 'edit'>>;
const g = globalThis as unknown as { __kbPresence?: Presence };
const presence: Presence = (g.__kbPresence ??= new Map());

function announce(doc: string) {
  const clients = presence.get(doc);
  const modes = [...(clients?.values() ?? [])];
  publish({ type: 'presence', doc, viewers: modes.length, editors: modes.filter((m) => m === 'edit').length });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const doc = (url.searchParams.get('doc') ?? '').slice(0, 200);
  const mode = url.searchParams.get('mode') === 'edit' ? 'edit' : 'view';
  const client = (url.searchParams.get('client') ?? '').slice(0, 64) || Math.random().toString(36).slice(2);

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      const onEvent = (e: LiveEvent) => {
        if (e.type === 'presence' && e.doc !== doc) return;
        send(`data: ${JSON.stringify(e)}\n\n`);
      };
      liveBus.on('event', onEvent);
      if (doc) {
        if (!presence.has(doc)) presence.set(doc, new Map());
        presence.get(doc)!.set(client, mode);
      }
      const ping = setInterval(() => send(': ping\n\n'), 25_000);
      cleanup = () => {
        cleanup = () => {};
        liveBus.off('event', onEvent);
        clearInterval(ping);
        if (doc) {
          presence.get(doc)?.delete(client);
          if (!presence.get(doc)?.size) presence.delete(doc);
          announce(doc);
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener('abort', () => cleanup());
      send('retry: 3000\n\n');
      if (doc) announce(doc);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
