'use client';

import { useEffect, useState } from 'react';
import { fsApi } from './api';
import { useDirs, useFM } from './store';
import { emitFsChange } from './events';
import type { ChangeEvent } from './types';

/** Keeps the browser in sync with the disk: refreshes loaded folders when the server's watcher reports changes. */
export function useFileWatcher(): boolean {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const es = new EventSource('/api/fs/events');
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = (msg) => {
      const events = JSON.parse(msg.data) as ChangeEvent[];
      const { refresh } = useDirs.getState();
      let rootsChanged = false;
      for (const ev of events) {
        for (const dir of ev.dirs) refresh(ev.rootId, dir);
        if (ev.rootMissing) rootsChanged = true;
      }
      if (rootsChanged) fsApi.roots().then(useFM.getState().setRoots, () => {});
      emitFsChange(events);
    };
    return () => es.close();
  }, []);
  return live;
}
