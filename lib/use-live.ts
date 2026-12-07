'use client';

import { useEffect, useRef, useState } from 'react';
import type { LiveEvent } from './live';

/** Stable id for this browser tab, so it doesn't count itself as "someone else" */
function clientId(): string {
  try {
    let id = sessionStorage.getItem('kb-client-id');
    if (!id) sessionStorage.setItem('kb-client-id', (id = Math.random().toString(36).slice(2, 12)));
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

/**
 * Subscribes to live updates. With `doc` (e.g. "kb:my-note") it also reports how many
 * other windows have that note open, and how many are editing it.
 */
export function useLive(doc: string | null, mode: 'view' | 'edit', onNote?: (e: Extract<LiveEvent, { type: 'note' }>) => void) {
  const [others, setOthers] = useState({ viewers: 0, editors: 0 });
  const handler = useRef(onNote);
  useEffect(() => {
    handler.current = onNote;
  });

  useEffect(() => {
    const params = new URLSearchParams({ mode, client: clientId() });
    if (doc) params.set('doc', doc);
    const es = new EventSource(`/api/live?${params}`);
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as LiveEvent;
      if (e.type === 'presence') {
        // Counts include this window
        setOthers({ viewers: Math.max(0, e.viewers - 1), editors: Math.max(0, e.editors - (mode === 'edit' ? 1 : 0)) });
      } else handler.current?.(e);
    };
    return () => es.close();
  }, [doc, mode]);

  return others;
}
