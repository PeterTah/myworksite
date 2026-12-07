import TurndownService from 'turndown';
import { getCategoryTree } from './categories';
import type { Note } from './notes';
import { contentToText } from './plain-text';
import { isServiceRequest } from './sr-template';
import { extractSignatures } from './search/signatures';
import { templateValues } from './template-vars';

/**
 * Turns a resolved Service Request into a reusable runbook draft: symptoms, environment,
 * cause, resolution steps and references are pulled from the case, customer details are
 * masked, and the runbook links back to the case.
 */

export interface RunbookDraft {
  title: string;
  category: string;
  subcategory: string;
  tags: string[];
  content: string;
  description: string;
}

function toMarkdown(note: Note): string {
  if (note.contentType !== 'html') return note.content;
  const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  return tidy(td.turndown(note.content));
}

/** Compact list markers ("-   x" → "- x"), no typed bullets, no whitespace-only lines */
function tidy(md: string): string {
  return md
    .replace(/^(\s*)([-*]|\d+\.)\s{2,}/gm, '$1$2 ')
    .replace(/^(\s*[-*]\s+)[•·▪]\s*/gm, '$1')
    .replace(/^[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n');
}

/** Splits Markdown into sections keyed by heading text */
function sections(md: string): { heading: string; body: string }[] {
  const out: { heading: string; body: string }[] = [];
  let cur = { heading: '', body: '' };
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^#{1,6}\s+(.*)$/) ?? line.match(/^\*\*([^*]{3,40}):?\*\*:?\s*$/);
    if (h) {
      out.push(cur);
      cur = { heading: h[1].replace(/[*_:]/g, '').trim(), body: '' };
    } else cur.body += `${line}\n`;
  }
  out.push(cur);
  return out.filter((s) => s.body.trim());
}

/** "**Issue:** text" style fields in a case note */
function field(md: string, name: string): string | undefined {
  const m = md.match(new RegExp(`\\*\\*${name}:?\\*\\*:?\\s*(.+)`, 'i'));
  const v = m?.[1].trim();
  return v && !/^\[.*\]$/.test(v) ? v : undefined;
}

const isPlaceholder = (s: string) => /^\s*(-\s*)?\[[^\]]*\]\s*$/.test(s);

function pick(secs: ReturnType<typeof sections>, re: RegExp): string {
  return secs
    .filter((s) => re.test(s.heading))
    .map((s) =>
      s.body
        .split('\n')
        .filter((l) => !isPlaceholder(l))
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
}

function redact(text: string, customer?: string): string {
  let t = text
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip-address>')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '<email>')
    .replace(/\b(?=[a-z0-9-]*\d)[a-z0-9-]+(?:\.[a-z0-9-]+){2,}\.(?:local|lan|corp|internal|com|net|org|ae|uk)\b/gi, (m) => (/broadcom|vmware|dell|microsoft|redhat/i.test(m) ? m : '<hostname>'));
  if (customer?.trim()) t = t.replace(new RegExp(customer.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<customer>');
  return t;
}

export async function promoteToRunbook(note: Note): Promise<RunbookDraft> {
  const md = toMarkdown(note);
  const secs = sections(md);
  const sig = extractSignatures(contentToText(note.content, note.contentType).replace(/^[\s•·▪-]+/gm, ''));

  const issue = field(md, 'Issue');
  const symptoms = [issue, ...sig.errors.slice(0, 6).map((e) => `\`${e.text.replace(/`/g, "'")}\``)].filter(Boolean).map((s) => `- ${s}`);
  const errorsSection = pick(secs, /errors? observed/i);
  const cause = [note.resolution && `Recorded resolution: ${note.resolution}`, pick(secs, /root cause|cause|findings|observation|analysis/i)].filter(Boolean).join('\n\n');
  const fix = pick(secs, /resolution|action plan|fix|workaround|solution|actions taken|next steps/i);
  const urls = [...new Set(md.match(/https?:\/\/[^\s)"'<>\]]+/g) ?? [])];
  const versions = [...new Set([note.version, ...sig.versions.slice(0, 6)].filter(Boolean))];

  const env = [note.product && `- **Product:** ${note.product}`, versions.length && `- **Versions seen:** ${versions.join(', ')}`].filter(Boolean).join('\n');
  const today = templateValues(new Date()).date;

  const body = `## Symptoms

${symptoms.join('\n') || '- [What the user or monitoring sees; paste exact error messages]'}
${errorsSection ? `\n${errorsSection}\n` : ''}
## Environment

${env || '- [Product and version]'}

## Cause

${cause || '[Why it happens]'}

## Resolution

${fix || '1. [Step]'}

## Verification

- [How to confirm it worked]

## References

${urls.map((u) => `- ${u}`).join('\n') || '- [KB links]'}
`;
  // Added after masking so the link back to the case keeps the case's real title
  const source = `\n## Source\n\nPromoted from case [[${note.title}]] on ${today}.\n`;

  // File the runbook under the product's category when one matches (e.g. "VxRail" → DELL / VxRail)
  // A case note's category is "Service Request"; other notes keep their own place
  let category = isServiceRequest(note.category) ? 'Runbooks' : note.category;
  let subcategory = isServiceRequest(note.category) ? '' : note.subcategory ?? '';
  if (note.product) {
    const p = note.product.toLowerCase();
    for (const c of await getCategoryTree()) {
      const sub = c.subcategories.find((s) => p.includes(s.name.toLowerCase()));
      if (sub) {
        category = c.name;
        subcategory = sub.name;
        break;
      }
      if (p.includes(c.name.toLowerCase())) category = c.name;
    }
  }

  const baseTitle = (issue ?? note.title).replace(/\bSR\s*#?\s*\d+\b/gi, '').replace(/\s+/g, ' ').trim();
  return {
    title: `Runbook: ${redact(baseTitle, note.customer)}`.slice(0, 140),
    description: note.description ? redact(note.description, note.customer) : '',
    category,
    subcategory,
    tags: [...new Set([...note.tags.filter((t) => t !== 'case'), 'runbook'])],
    content: `${redact(body, note.customer).replace(/\n{3,}/g, '\n\n').trimEnd()}\n${source}`,
  };
}
