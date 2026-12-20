'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import { fsApi } from '@/lib/folder-mapping/api';
import { useFM } from '@/lib/folder-mapping/store';
import { useFileWatcher } from '@/lib/folder-mapping/useFileWatcher';
import FolderTreePane from './FolderTreePane';
import FileList from './FileList';
import ContentViewer from './ContentViewer';
import FolderMapper from './FolderMapper';
import { DialogHost, toast } from './Dialogs';
import { baseName, parentRel } from '@/lib/folder-mapping/types';

type Tab = 'tree' | 'files' | 'note';

/** True below the md breakpoint, where three panes don't fit */
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return narrow;
}

/** Makes the workspace fill the window below the site header. */
function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const update = () => {
      const top = (ref.current?.getBoundingClientRect().top ?? 0) + window.scrollY;
      setHeight(Math.max(420, window.innerHeight - top - 16));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return { ref, height };
}

/**
 * The /folders workspace: folder tree | file list | content, full width.
 * (The Local Folders section in the Knowledge Base sidebar links here.)
 */
export default function FolderWorkspace() {
  const setRoots = useFM((s) => s.setRoots);
  const [mapper, setMapper] = useState<{ hint?: { path?: string; message?: string } } | null>(null);
  const live = useFileWatcher();
  const { ref, height } = useFillHeight();
  const layout = useDefaultLayout({ id: 'folder-mapping-panes', storage: localStorage });

  useEffect(() => {
    fsApi
      .roots()
      .then((roots) => {
        setRoots(roots);
        // Drop persisted selections that point at folders which are no longer mapped
        const ids = new Set(roots.map((r) => r.id));
        const s = useFM.getState();
        if (s.selectedFolder && !ids.has(s.selectedFolder.rootId)) useFM.setState({ selectedFolder: null });
        if (s.openFile && !ids.has(s.openFile.rootId)) useFM.setState({ openFile: null });
      })
      .catch((e: Error) => toast(e.message, 'error'));
  }, [setRoots]);

  // Deep link from search, the palette or the trash: /folders?root=<id>&path=<file>
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const rootId = p.get('root');
    const rel = p.get('path');
    if (!rootId || rel === null) return;
    const fm = useFM.getState();
    fm.setListView('folder');
    fm.expandTo({ rootId, rel: parentRel(rel) }, true);
    fm.selectFolder({ rootId, rel: parentRel(rel) });
    fm.openFileRef({ rootId, rel, name: baseName(rel) });
    window.history.replaceState(null, '', '/folders');
  }, []);

  // On phones: one pane at a time, moving forward as you pick a folder and then a file
  const narrow = useNarrow();
  const [tab, setTab] = useState<Tab>(() => (useFM.getState().openFile ? 'note' : 'tree'));
  useEffect(
    () =>
      useFM.subscribe((s, prev) => {
        if (s.openFile && s.openFile !== prev.openFile) setTab('note');
        else if (s.selectedFolder !== prev.selectedFolder || s.listView !== prev.listView) setTab('files');
      }),
    [],
  );

  const requestMap = useCallback((hint?: { path?: string; message?: string }) => setMapper({ hint }), []);

  if (narrow) {
    const tabs: [Tab, string][] = [
      ['tree', 'Folders'],
      ['files', 'Files'],
      ['note', 'Note'],
    ];
    return (
      <div ref={ref} style={{ height }} className="fm fm-shell relative flex flex-col overflow-hidden rounded-2xl">
        <div role="tablist" aria-label="Pane" className="fm-segmented m-2 flex shrink-0 rounded-md p-0.5 text-[13px]">
          {tabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded px-2 py-1.5 ${tab === id ? 'fm-seg-active' : ''}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1">
          {tab === 'tree' ? <FolderTreePane onMapRequest={requestMap} /> : tab === 'files' ? <FileList /> : <ContentViewer />}
        </div>
        <FolderMapper open={!!mapper} hint={mapper?.hint} onClose={() => setMapper(null)} />
        <DialogHost />
      </div>
    );
  }

  return (
    <div ref={ref} style={{ height }} className="fm fm-shell relative overflow-hidden rounded-2xl">
      <Group orientation="horizontal" id="folder-mapping-panes" defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged} className="h-full">
        <Panel id="tree" defaultSize="22" minSize={200} maxSize="45">
          <FolderTreePane onMapRequest={requestMap} />
        </Panel>
        <Separator className="fm-separator" />
        <Panel id="files" defaultSize="24" minSize={220} maxSize="45">
          <FileList />
        </Panel>
        <Separator className="fm-separator" />
        <Panel id="content" defaultSize="54" minSize={320}>
          <ContentViewer />
        </Panel>
      </Group>

      <div
        className="pointer-events-none absolute bottom-1.5 left-3 flex items-center gap-1.5 text-[10.5px] text-[var(--fm-muted)]"
        title={live ? 'Watching mapped folders for changes' : 'Live updates disconnected; reconnecting…'}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-emerald-400' : 'bg-amber-400'}`} />
        {live ? 'Live' : 'Offline'}
      </div>

      <FolderMapper open={!!mapper} hint={mapper?.hint} onClose={() => setMapper(null)} />
      <DialogHost />
    </div>
  );
}
