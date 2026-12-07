'use client';

import { memo, type CSSProperties } from 'react';
import { kindOf } from '@/lib/folder-mapping/file-types';
import { ChevronIcon, DriveIcon, FileIcon, FolderIcon } from './Icons';

export type TreeRow =
  | { type: 'root'; key: string; rootId: string; rel: ''; name: string; depth: 0; expanded: boolean; loading: boolean; missing: boolean; hasChildren: true }
  | { type: 'folder'; key: string; rootId: string; rel: string; name: string; depth: number; expanded: boolean; loading: boolean; hasChildren: boolean }
  | { type: 'file'; key: string; rootId: string; rel: string; name: string; depth: number }
  | { type: 'status'; key: string; text: string; depth: number; error?: boolean };

export const ROW_HEIGHT = 30;
const INDENT = 12;
/** Row metrics of the workspace's own tree pane on /folders */
export const PANE_ROW_HEIGHT = 28;
const PANE_INDENT = 14;

interface Props {
  row: TreeRow;
  style: CSSProperties;
  selected: boolean;
  focused: boolean;
  /** Plays the slide-in animation (row was just revealed by expanding its parent) */
  animate: number | null;
  onToggle: (row: TreeRow) => void;
  onActivate: (row: TreeRow, index: number) => void;
  onContextMenu: (e: React.MouseEvent, row: TreeRow) => void;
  index: number;
  /** 'pane' = the /folders workspace tree, 'sidebar' = the Local Folders sidebar section */
  variant?: 'pane' | 'sidebar';
}

/**
 * One row of the sidebar folder tree. Styled like the Knowledge Base rows above it:
 * mapped roots look like categories, subfolders like sub-categories.
 */
function FolderNode(props: Props) {
  return props.variant === 'pane' ? <PaneNode {...props} /> : <SidebarNode {...props} />;
}

function SidebarNode({ row, style, selected, focused, animate, onToggle, onActivate, onContextMenu, index }: Props) {
  const pad = row.depth * INDENT;
  const guides = Array.from({ length: row.depth }, (_, i) => (
    <span key={i} aria-hidden className="pointer-events-none absolute bottom-0 top-0 w-px bg-gray-200 dark:bg-gray-700" style={{ left: 9 + i * INDENT }} />
  ));
  const anim = animate !== null ? { animationDelay: `${Math.min(animate, 12) * 14}ms` } : undefined;
  const enter = animate !== null ? 'fm-row-enter' : '';

  if (row.type === 'status') {
    return (
      <div style={style} className="relative">
        {guides}
        <p style={{ paddingLeft: pad + 22, ...anim }} className={`flex h-full items-center truncate text-xs ${row.error ? 'text-red-600 dark:text-red-400' : 'text-gray-400'} ${enter}`}>
          {row.text}
        </p>
      </div>
    );
  }

  const isRoot = row.type === 'root';
  const isFolder = isRoot || row.type === 'folder';
  const expanded = isFolder && row.expanded;
  const labelClass = isRoot
    ? `text-xs font-semibold uppercase tracking-wide ${selected ? 'text-blue-700 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400'}`
    : `text-sm ${row.type === 'folder' ? 'font-medium' : ''} ${selected ? 'text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-300'}`;

  return (
    <div style={style} className="relative">
      {guides}
      <div
        role="treeitem"
        aria-level={row.depth + 1}
        aria-expanded={isFolder && row.hasChildren ? expanded : undefined}
        aria-selected={selected}
        id={`fm-tree-${index}`}
        onClick={() => onActivate(row, index)}
        onDoubleClick={() => isFolder && row.hasChildren && onToggle(row)}
        onContextMenu={(e) => onContextMenu(e, row)}
        title={isRoot ? undefined : row.rel}
        style={{ marginLeft: pad, ...anim }}
        className={`fm-side-row flex h-full cursor-pointer select-none items-center gap-1 rounded pr-1 transition-colors ${
          selected ? 'bg-blue-50 dark:bg-blue-950' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
        } ${focused ? 'fm-focused' : ''} ${enter}`}
      >
        {isFolder && row.hasChildren ? (
          <button
            tabIndex={-1}
            aria-label={expanded ? `Collapse ${row.name}` : `Expand ${row.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(row);
            }}
            className="flex h-6 w-5 shrink-0 items-center justify-center pl-1 text-gray-400 hover:text-blue-600"
          >
            <ChevronIcon width={12} height={12} strokeWidth={2.5} className={`fm-chevron ${expanded ? 'rotate-90' : ''}`} />
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}

        {!isRoot &&
          (row.type === 'folder' ? (
            <FolderIcon open={expanded} width={15} height={15} className="fm-folder-icon shrink-0" />
          ) : (
            <FileIcon kind={kindOf(row.name)} size={15} />
          ))}

        <span className={`ml-0.5 min-w-0 flex-1 truncate ${labelClass} ${isRoot && row.missing ? 'line-through opacity-60' : ''}`}>{row.name}</span>
        {isFolder && row.loading && <span className="fm-spinner shrink-0" />}
        {isRoot && row.missing && <span className="shrink-0 text-[10px] font-medium text-red-500">missing</span>}
      </div>
    </div>
  );
}

/** Row style of the workspace's own tree pane (dark file-explorer look). */
function PaneNode({ row, style, selected, focused, animate, onToggle, onActivate, onContextMenu, index }: Props) {
  const pad = 8 + row.depth * PANE_INDENT;
  const guides = Array.from({ length: row.depth }, (_, i) => <span key={i} className="fm-guide" style={{ left: 8 + i * PANE_INDENT + 7 }} />);
  const anim = animate !== null ? { animationDelay: `${Math.min(animate, 12) * 14}ms` } : undefined;

  if (row.type === 'status') {
    return (
      <div style={style} className="relative">
        {guides}
        <div
          style={{ paddingLeft: pad + 22, ...anim }}
          className={`flex h-full items-center truncate text-[12px] italic ${row.error ? 'text-[var(--fm-danger)]' : 'text-[var(--fm-muted)]'} ${animate !== null ? 'fm-row-enter' : ''}`}
        >
          {row.text}
        </div>
      </div>
    );
  }

  const isFolder = row.type === 'root' || row.type === 'folder';
  const expanded = isFolder && row.expanded;

  return (
    <div style={style} className="relative px-1.5">
      {guides}
      <div
        role="treeitem"
        aria-level={row.depth + 1}
        aria-expanded={isFolder && row.hasChildren ? expanded : undefined}
        aria-selected={selected}
        id={`fm-tree-${index}`}
        onClick={() => onActivate(row, index)}
        onDoubleClick={() => isFolder && row.hasChildren && onToggle(row)}
        onContextMenu={(e) => onContextMenu(e, row)}
        title={row.type === 'root' ? undefined : row.rel}
        style={{ paddingLeft: pad - 6, ...anim }}
        className={`fm-tree-row group relative flex h-full cursor-pointer select-none items-center gap-1 rounded-md pr-2 text-[13px] ${
          selected ? 'fm-selected' : ''
        } ${focused ? 'fm-focused' : ''} ${row.type === 'root' ? 'font-semibold' : ''} ${animate !== null ? 'fm-row-enter' : ''}`}
      >
        {isFolder && row.hasChildren ? (
          <button
            tabIndex={-1}
            aria-label={expanded ? 'Collapse' : 'Expand'}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(row);
            }}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--fm-muted)] hover:bg-[var(--fm-hover-strong)] hover:text-[var(--fm-text)]"
          >
            <ChevronIcon width={13} height={13} className={`fm-chevron ${expanded ? 'rotate-90' : ''}`} />
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}

        {row.type === 'root' ? (
          <DriveIcon className={`shrink-0 ${row.missing ? 'text-[var(--fm-danger)]' : 'text-[var(--fm-accent)]'}`} />
        ) : row.type === 'folder' ? (
          <FolderIcon open={expanded} className="fm-folder-icon shrink-0" />
        ) : (
          <FileIcon kind={kindOf(row.name)} />
        )}

        <span className={`ml-1 truncate ${row.type === 'root' && row.missing ? 'line-through opacity-60' : ''}`}>{row.name}</span>
        {isFolder && row.loading && <span className="fm-spinner ml-auto shrink-0" />}
        {row.type === 'root' && row.missing && <span className="ml-auto shrink-0 text-[11px] font-normal text-[var(--fm-danger)]">missing</span>}
      </div>
    </div>
  );
}

export default memo(FolderNode);
