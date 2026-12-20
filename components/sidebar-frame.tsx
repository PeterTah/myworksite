'use client';

import { useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TODAY_ICON, TOOL_LINKS, ToolIcon, useOpenToday } from '@/components/quick-links';

const EVENT = 'kb-sidebar-frame';

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(EVENT, cb);
  };
}

/**
 * The left sidebar on every page. It can shrink to a slim rail of icons (button or Ctrl+\)
 * for full-width work. Wide workspaces (Local Folders, Graph) remember their own setting and
 * start as a rail.
 */
export default function SidebarFrame({ children, workspace = false }: { children: React.ReactNode; workspace?: boolean }) {
  const key = workspace ? 'kb-sidebar-hidden-workspace' : 'kb-sidebar-hidden';
  const fallback = workspace ? '1' : '0';
  const hidden =
    useSyncExternalStore(
      subscribe,
      () => {
        try {
          return localStorage.getItem(key) ?? fallback;
        } catch {
          return fallback;
        }
      },
      () => fallback,
    ) === '1';

  const pathname = usePathname();
  const today = useOpenToday();

  const setHidden = (v: boolean) => {
    try {
      localStorage.setItem(key, v ? '1' : '0');
    } catch {
      // storage unavailable
    }
    window.dispatchEvent(new Event(EVENT));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setHidden(!hidden);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const railBtn = 'flex h-9 w-9 items-center justify-center rounded-[10px] text-gray-600 hover:bg-white/70 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800';

  if (hidden) {
    return (
      <aside className="below-banner screen-below-banner sticky hidden w-12 shrink-0 flex-col items-center gap-1 border-r border-gray-200 bg-gray-100 py-3 dark:border-gray-800 dark:bg-gray-900 md:flex" aria-label="Sidebar (collapsed)">
        <button type="button" onClick={() => setHidden(false)} className={railBtn} title="Show sidebar (Ctrl+\)" aria-label="Show sidebar">
          <ToolIcon d="M3 4h18v16H3zM9 4v16M13 10l2 2-2 2" />
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('kb-open-palette', { detail: 'goto' }))}
          className={railBtn}
          title="Jump to… (Ctrl+P)"
          aria-label="Jump to a note"
        >
          <ToolIcon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />
        </button>
        <div className="my-1 h-px w-6 bg-gray-200 dark:bg-gray-700" />
        <Link href="/" className={`${railBtn} ${pathname === '/' ? 'bg-white text-blue-600 shadow-sm ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700' : ''}`} title="Home" aria-label="Home">
          <ToolIcon d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />
        </Link>
        <button type="button" onClick={() => void today()} className={railBtn} title="Today's daily note (Alt+D)" aria-label="Today's daily note">
          <ToolIcon d={TODAY_ICON} />
        </button>
        {TOOL_LINKS.map((l) => {
          const active = !l.href.includes('?') && pathname === l.href;
          return (
            <Link key={l.href} href={l.href} className={`${railBtn} ${active ? 'bg-white text-blue-600 shadow-sm ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700' : ''}`} title={l.label} aria-label={l.label}>
              <ToolIcon d={l.icon} />
            </Link>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="below-banner screen-below-banner sticky hidden w-[253px] shrink-0 overflow-y-auto border-r border-gray-200 bg-gray-100 px-2 pb-6 pt-[22px] dark:border-gray-800 dark:bg-gray-900 md:block">
      <div className="absolute right-5 top-4">
        <button type="button" onClick={() => setHidden(true)} className="rounded-md p-1.5 text-gray-500 hover:bg-white hover:text-blue-600 dark:hover:bg-gray-800" title="Hide sidebar (Ctrl+\)" aria-label="Hide sidebar">
          <ToolIcon d="M3 4h18v16H3zM9 4v16M15 10l-2 2 2 2" />
        </button>
      </div>
      {children}
    </aside>
  );
}
