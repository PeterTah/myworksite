'use client';

import type { ChangeEvent } from './types';

/** In-page fan-out of file-system change events received over SSE. */
type Listener = (events: ChangeEvent[]) => void;
const listeners = new Set<Listener>();

export function onFsChange(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function emitFsChange(events: ChangeEvent[]) {
  for (const l of listeners) l(events);
}
