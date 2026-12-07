import type { SVGProps } from 'react';
import type { FileKind } from '@/lib/folder-mapping/file-types';

type P = SVGProps<SVGSVGElement>;
const base = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const ChevronIcon = (p: P) => (
  <svg {...base} {...p}><path d="m9 6 6 6-6 6" /></svg>
);

export const FolderIcon = ({ open, ...p }: P & { open?: boolean }) =>
  open ? (
    <svg {...base} {...p} fill="currentColor" stroke="none">
      <path opacity=".55" d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6c.6 0 1.2.24 1.6.66L12 6h6.5A2.5 2.5 0 0 1 21 8.5V9H3z" />
      <path d="M2.2 10.6A1.5 1.5 0 0 1 3.66 9h17.08a1.5 1.5 0 0 1 1.45 1.86l-1.75 7A2.5 2.5 0 0 1 18 19.75H5.5A2.5 2.5 0 0 1 3.06 17.8z" />
    </svg>
  ) : (
    <svg {...base} {...p} fill="currentColor" stroke="none">
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6c.6 0 1.2.24 1.6.66L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
    </svg>
  );

export const DriveIcon = (p: P) => (
  <svg {...base} {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 14h18M7 16.5h.01M10.5 16.5h.01" /></svg>
);

export const StarIcon = ({ filled, ...p }: P & { filled?: boolean }) => (
  <svg {...base} {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3.5 2.6 5.3 5.9.86-4.25 4.14 1 5.86L12 16.9l-5.25 2.76 1-5.86L3.5 9.66l5.9-.86z" />
  </svg>
);

export const ClockIcon = (p: P) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
);

export const SearchIcon = (p: P) => (
  <svg {...base} {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
);

export const PlusIcon = (p: P) => (
  <svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>
);

export const XIcon = (p: P) => (
  <svg {...base} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
);

export const RefreshIcon = (p: P) => (
  <svg {...base} {...p}><path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v3.5h3.5M4 13a8 8 0 0 0 14.6 4.5M20 20v-3.5h-3.5" /></svg>
);

export const SortIcon = ({ dir, ...p }: P & { dir: 'asc' | 'desc' }) => (
  <svg {...base} {...p} width={12} height={12}>{dir === 'asc' ? <path d="m6 15 6-6 6 6" /> : <path d="m6 9 6 6 6-6" />}</svg>
);

export const ListTreeIcon = (p: P) => (
  <svg {...base} {...p}><path d="M4 5h6M8 12h6M8 19h6M4 5v14M4 12h4M4 19h4M16 5h4M18 12h2M18 19h2" /></svg>
);

const KIND_COLORS: Record<FileKind, string> = {
  markdown: '#60a5fa',
  text: '#a1a1aa',
  code: '#fbbf24',
  html: '#fb923c',
  image: '#34d399',
  pdf: '#f87171',
  docx: '#3b82f6',
  binary: '#71717a',
};

const KIND_LABEL: Partial<Record<FileKind, string>> = { markdown: 'MD', code: '</>', html: 'HTML', pdf: 'PDF', docx: 'W' };

/** Document icon tinted by file type, with a tiny type badge. */
export function FileIcon({ kind, size = 16 }: { kind: FileKind; size?: number }) {
  const color = KIND_COLORS[kind];
  const label = KIND_LABEL[kind];
  if (kind === 'image') {
    return (
      <svg {...base} width={size} height={size} style={{ color }} aria-hidden>
        <rect x="3.5" y="4" width="17" height="16" rx="2.5" /><circle cx="9" cy="9.5" r="1.6" /><path d="m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ color }}>
      <path d="M6.5 2.75h7.2l5.05 5.05V19.5a1.75 1.75 0 0 1-1.75 1.75H6.5a1.75 1.75 0 0 1-1.75-1.75v-15A1.75 1.75 0 0 1 6.5 2.75z" fill="currentColor" opacity=".16" stroke="currentColor" strokeWidth="1.5" />
      <path d="M13.5 3v4.25a.75.75 0 0 0 .75.75h4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {label ? (
        <text x="11.75" y="17.6" textAnchor="middle" fontSize={label.length > 2 ? 5.2 : 6.4} fontWeight="700" fill="currentColor" fontFamily="system-ui, sans-serif">
          {label}
        </text>
      ) : (
        <path d="M8.5 12.5h7M8.5 15.5h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      )}
    </svg>
  );
}
