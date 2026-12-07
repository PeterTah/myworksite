import { subscribe } from '@/lib/folder-mapping/FileWatcher';
import { guard } from '@/lib/folder-mapping/guard';

export const dynamic = 'force-dynamic';

/** Server-Sent Events stream of file-system changes in mapped folders. */
export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;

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
      const unsubscribe = subscribe((events) => send(`data: ${JSON.stringify(events)}\n\n`));
      const ping = setInterval(() => send(': ping\n\n'), 25_000);
      cleanup = () => {
        cleanup = () => {};
        unsubscribe();
        clearInterval(ping);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener('abort', () => cleanup());
      send('retry: 3000\n\n');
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
