import { common, createLowlight } from 'lowlight';
import powershell from 'highlight.js/lib/languages/powershell';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import nginx from 'highlight.js/lib/languages/nginx';
import dos from 'highlight.js/lib/languages/dos';

// Shared between the editor (lowlight) and the viewers (highlight.js)
export const extraLanguages = { powershell, dockerfile, nginx, dos };

export const lowlight = createLowlight({ ...common, ...extraLanguages });

// Languages offered in the code block language picker ('' = detect automatically)
export const CODE_LANGUAGES: { value: string; label: string }[] = [
  { value: '', label: 'Auto-detect' },
  { value: 'plaintext', label: 'Plain text' },
  { value: 'bash', label: 'Bash' },
  { value: 'shell', label: 'Shell session' },
  { value: 'powershell', label: 'PowerShell' },
  { value: 'dos', label: 'Batch (cmd)' },
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'scss', label: 'SCSS' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'xml', label: 'XML' },
  { value: 'sql', label: 'SQL' },
  { value: 'ini', label: 'INI / TOML' },
  { value: 'dockerfile', label: 'Dockerfile' },
  { value: 'nginx', label: 'Nginx' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'diff', label: 'Diff' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'java', label: 'Java' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'csharp', label: 'C#' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'perl', label: 'Perl' },
  { value: 'lua', label: 'Lua' },
  { value: 'r', label: 'R' },
  { value: 'swift', label: 'Swift' },
  { value: 'graphql', label: 'GraphQL' },
  { value: 'makefile', label: 'Makefile' },
];

const ALIASES: Record<string, string> = {
  js: 'javascript', ts: 'typescript', py: 'python', sh: 'bash', zsh: 'bash', ps: 'powershell', ps1: 'powershell',
  yml: 'yaml', htm: 'html', cmd: 'dos', bat: 'dos', 'c#': 'csharp', cs: 'csharp', 'c++': 'cpp', rs: 'rust', rb: 'ruby',
  md: 'markdown', docker: 'dockerfile', console: 'shell', text: 'plaintext', txt: 'plaintext',
};

/** The picker value for a stored language name (handles aliases like "js" or "ps1") */
export function canonicalLanguage(lang: string | null | undefined): string {
  const l = (lang ?? '').trim().toLowerCase();
  return ALIASES[l] ?? l;
}

/** Display name for a language, e.g. "typescript" → "TypeScript" */
export function languageLabel(lang: string | null | undefined): string {
  const l = canonicalLanguage(lang);
  if (!l) return 'Auto-detect';
  return CODE_LANGUAGES.find((c) => c.value === l)?.label ?? l;
}
