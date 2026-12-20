// Dot colour for a category, the same everywhere it appears. Safe to import on the server and in the browser.
const KNOWN: Record<string, string> = {
  vmware: '#0d9488',
  dell: '#2563eb',
  'service request': '#7c3aed',
  azure: '#0ea5e9',
  'daily notes': '#d97706',
  linux: '#ea580c',
  meetings: '#e11d48',
  notes: '#64748b',
  'personal notes': '#059669',
};
const OTHERS = ['#0891b2', '#4f46e5', '#c026d3', '#65a30d', '#dc2626', '#ca8a04', '#0f766e', '#9333ea'];

export function categoryColor(name: string): string {
  const key = name.trim().toLowerCase();
  if (KNOWN[key]) return KNOWN[key];
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHERS[h % OTHERS.length];
}
