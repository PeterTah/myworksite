import { EventEmitter } from 'events';

/**
 * In-process event bus for live updates: note saves, deletes and presence changes are
 * published here and streamed to open browser windows by /api/live.
 */

export type LiveEvent =
  | { type: 'note'; slug: string; action: 'saved' | 'deleted' | 'created'; at: number; by?: string }
  | { type: 'presence'; doc: string; viewers: number; editors: number };

const g = globalThis as unknown as { __kbLive?: EventEmitter };
export const liveBus: EventEmitter = (g.__kbLive ??= new EventEmitter().setMaxListeners(0));

export function publish(event: LiveEvent): void {
  liveBus.emit('event', event);
}
