import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { NOTES_DIR } from './app-data';
import { fillTemplate, templateValues } from './template-vars';

/**
 * Note templates are Markdown files in notes/_templates/. The front matter sets defaults
 * for the new note (title pattern, category, tags); the body may use {{variables}}.
 */

export const TEMPLATES_DIR = path.join(NOTES_DIR, '_templates');

export interface Template {
  id: string;
  name: string;
  description: string;
  title: string;
  category: string;
  subcategory: string;
  tags: string[];
  body: string;
}

export interface FilledTemplate {
  title: string;
  category: string;
  subcategory: string;
  tags: string[];
  content: string;
}

const SEEDS: Record<string, { name: string; description: string; title?: string; category?: string; subcategory?: string; tags?: string[]; body: string }> = {
  'sr-case-notes': {
    name: 'SR case notes',
    description: 'Case notes update for a Service Request',
    category: 'Service Request',
    tags: ['case'],
    body: `## CASE NOTES UPDATE

**Date/Time:** {{sr_date}}

**Log Type:** [Customer Inbound / Customer Outbound / No Contact / Service Provider]

---

### SITUATION

**Issue:** [Brief description of the problem.]

**Customer Impact:** [Describe business or service impact.]

**Current Status:** [Current state of the issue.]

---

### ACTIONS TAKEN

- [Action 1]
- [Action 2]

**Logs Reviewed:**

- [Log 1]

**Customer Interaction:**

- [Meeting / Call / Email / Teams Session]
- [Summary of discussion]

---

### RESULTS

**Findings:**

- [Finding 1]

**Errors Observed:**

- [Error 1]

**Outcome:** [Issue persists / Issue resolved / Monitoring / Pending Engineering]

---

### NEXT STEPS

**Customer Actions:**

- [Action]

**Support Actions:**

- [Action]

**Engineering Actions:**

- [Action]

**Follow-Up Plan:**

- [Scheduled meeting, callback, monitoring, escalation]

**Owner:** [Customer / Support / Engineering]
`,
  },
  runbook: {
    name: 'Runbook',
    description: 'Reusable fix for a known problem',
    title: 'Runbook: {{title}}',
    tags: ['runbook'],
    body: `## Symptoms

- [What the user or monitoring sees; paste exact error messages]

## Environment

- **Product / version:** [e.g. VxRail 9.1, vCenter 8.0 U3]

## Cause

[Why it happens]

## Resolution

1. [Step]
2. [Step]

## Verification

- [How to confirm it worked]

## Rollback

- [How to undo, if needed]

## References

- [KB links]
`,
  },
  'kb-summary': {
    name: 'Vendor KB summary',
    description: 'Short summary of a vendor knowledge base article',
    title: 'KB {{title}}',
    tags: ['kb'],
    body: `**Source:** [link to the article]

## Applies to

- [Products and versions]

## Problem

[Symptoms in one or two lines]

## Fix / workaround

1. [Step]

## Notes

- [Caveats, things that surprised you]
`,
  },
  'meeting-notes': {
    name: 'Meeting notes',
    description: 'Attendees, decisions and action items',
    title: '{{title}} – {{date}}',
    category: 'Personal Notes',
    tags: ['meeting'],
    body: `**Date:** {{date}} {{time}}

**Attendees:** [names]

## Agenda

- [Topic]

## Notes

-

## Decisions

-

## Action items

- [ ] [Owner] – [Action] – [Due]
`,
  },
  'daily-note': {
    name: 'Daily note',
    description: 'Scratchpad for the day',
    title: '{{date}} {{weekday}}',
    category: 'Daily Notes',
    tags: ['daily'],
    body: `## Today

- [ ]

## Notes

-

## Cases touched

-
`,
  },
  'troubleshooting-log': {
    name: 'Troubleshooting log',
    description: 'Timeline of checks while working a problem',
    title: 'Troubleshooting: {{title}}',
    tags: ['troubleshooting'],
    body: `**Started:** {{datetime}}

## Problem

[Exact error / symptom]

## Timeline

| Time | Check / action | Result |
| --- | --- | --- |
| {{time}} |  |  |

## Hypotheses

- [ ]

## Outcome

[What fixed it, or where it was escalated]
`,
  },
};

function seed() {
  if (fs.existsSync(TEMPLATES_DIR)) return;
  fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
  for (const [id, t] of Object.entries(SEEDS)) {
    const { body, ...data } = t;
    fs.writeFileSync(path.join(TEMPLATES_DIR, `${id}.md`), matter.stringify(body, data), 'utf8');
  }
}

const validId = (id: string) => /^[\w-]+$/.test(id);

function parse(id: string, raw: string): Template {
  const { data, content } = matter(raw, {});
  return {
    id,
    name: String(data.name ?? id),
    description: String(data.description ?? ''),
    title: String(data.title ?? '{{title}}'),
    category: String(data.category ?? ''),
    subcategory: String(data.subcategory ?? ''),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    body: content.replace(/^\n+/, ''),
  };
}

export function listTemplates(): Template[] {
  seed();
  return fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith('.md') && validId(f.slice(0, -3)))
    .map((f) => parse(f.slice(0, -3), fs.readFileSync(path.join(TEMPLATES_DIR, f), 'utf8')))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getTemplate(id: string): Template | null {
  seed();
  if (!validId(id)) return null;
  const file = path.join(TEMPLATES_DIR, `${id}.md`);
  return fs.existsSync(file) ? parse(id, fs.readFileSync(file, 'utf8')) : null;
}

export function saveTemplate(t: Omit<Template, 'id'> & { id?: string }): Template {
  seed();
  const id = t.id && validId(t.id) ? t.id : t.name.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || `template-${Date.now()}`;
  const data: Record<string, unknown> = { name: t.name.trim() || id, description: t.description ?? '' };
  if (t.title?.trim()) data.title = t.title.trim();
  if (t.category?.trim()) data.category = t.category.trim();
  if (t.subcategory?.trim()) data.subcategory = t.subcategory.trim();
  if (t.tags?.length) data.tags = t.tags;
  fs.writeFileSync(path.join(TEMPLATES_DIR, `${id}.md`), matter.stringify(t.body ?? '', data), 'utf8');
  return getTemplate(id)!;
}

export function deleteTemplate(id: string): void {
  if (!validId(id)) return;
  fs.rmSync(path.join(TEMPLATES_DIR, `${id}.md`), { force: true });
}

/** A template with its variables filled in, ready to become a new note */
export function fillFor(t: Template, title = '', date = new Date()): FilledTemplate {
  const values = templateValues(date, title);
  return {
    // With no title given, a pattern that is only {{title}} leaves the title empty for the user
    title: !title && /^\{\{\s*title\s*\}\}$/.test(t.title.trim()) ? '' : fillTemplate(t.title, values).trim(),
    category: t.category,
    subcategory: t.subcategory,
    tags: t.tags,
    content: fillTemplate(t.body, values),
  };
}
