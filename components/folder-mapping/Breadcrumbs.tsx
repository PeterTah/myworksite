'use client';

import { Fragment } from 'react';
import { useFM } from '@/lib/folder-mapping/store';
import { ChevronIcon, DriveIcon } from './Icons';

/**
 * Root › Folder › Subfolder [› file]. Every folder segment is a link that selects
 * that folder and reveals it in the tree.
 */
export default function Breadcrumbs({ rootId, rel, isFile = false }: { rootId: string; rel: string; isFile?: boolean }) {
  const root = useFM((s) => s.roots.find((r) => r.id === rootId));
  const selectFolder = useFM((s) => s.selectFolder);
  const expandTo = useFM((s) => s.expandTo);
  if (!root) return null;

  const parts = rel.split('/').filter(Boolean);
  const go = (i: number) => {
    const target = { rootId, rel: parts.slice(0, i).join('/') };
    expandTo(target, true);
    selectFolder(target);
  };

  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-0.5 overflow-hidden text-[12.5px] text-[var(--fm-muted)]" title={root.path + (rel ? `/${rel}` : '')}>
      <button onClick={() => go(0)} className="fm-crumb flex shrink-0 items-center gap-1.5">
        <DriveIcon width={14} height={14} />
        {root.name}
      </button>
      {parts.map((p, i) => {
        const last = i === parts.length - 1;
        return (
          <Fragment key={i}>
            <ChevronIcon width={12} height={12} className="shrink-0 opacity-60" />
            {last && isFile ? (
              <span className="truncate px-1 font-medium text-[var(--fm-text)]">{p}</span>
            ) : (
              <button onClick={() => go(i + 1)} className={`fm-crumb truncate ${last ? 'font-medium text-[var(--fm-text)]' : ''}`}>
                {p}
              </button>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
