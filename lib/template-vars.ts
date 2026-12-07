// Variables available in note templates. Safe to import on the server and in the browser.

import { formatSrDate } from './sr-template';

export const TEMPLATE_VARIABLES: { name: string; example: string }[] = [
  { name: 'title', example: 'The note title' },
  { name: 'date', example: '2026-12-02' },
  { name: 'time', example: '14:05' },
  { name: 'datetime', example: '2026-12-02 14:05' },
  { name: 'weekday', example: 'Wednesday' },
  { name: 'year', example: '2026' },
  { name: 'month', example: 'December' },
  { name: 'day', example: '02' },
  { name: 'sr_date', example: '02-DEC-2026 14:05 UTC' },
];

const pad = (n: number) => String(n).padStart(2, '0');

export function templateValues(date: Date, title = ''): Record<string, string> {
  const d = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const t = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return {
    title,
    date: d,
    time: t,
    datetime: `${d} ${t}`,
    weekday: date.toLocaleDateString('en-US', { weekday: 'long' }),
    year: String(date.getFullYear()),
    month: date.toLocaleDateString('en-US', { month: 'long' }),
    day: pad(date.getDate()),
    sr_date: formatSrDate(date),
  };
}

/** Replaces {{variable}} placeholders; unknown ones are left as typed */
export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, name: string) => values[name.toLowerCase()] ?? m);
}
