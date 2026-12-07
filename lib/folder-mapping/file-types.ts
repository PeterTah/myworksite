// How each file extension is opened in the content pane. Shared by client and server.

export type FileKind = 'markdown' | 'text' | 'code' | 'html' | 'image' | 'pdf' | 'docx' | 'binary';

const CODE_LANGS: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  json: 'json', jsonc: 'json',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin',
  c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cc: 'cpp', cs: 'csharp',
  php: 'php', swift: 'swift', sql: 'sql',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  ps1: 'powershell', psm1: 'powershell', psd1: 'powershell',
  bat: 'dos', cmd: 'dos',
  yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'ini',
  xml: 'xml', svg: 'xml', css: 'css', scss: 'scss', less: 'less',
  dockerfile: 'dockerfile', makefile: 'makefile', diff: 'diff', patch: 'diff',
  lua: 'lua', r: 'r', pl: 'perl', vue: 'xml', graphql: 'graphql', tf: 'ini',
};

const TEXT_EXTS = new Set(['txt', 'log', 'csv', 'tsv', 'text', 'rtf', 'gitignore', '']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico']);

export function extOf(name: string): string {
  const lower = name.toLowerCase();
  if (lower === 'dockerfile' || lower === 'makefile') return lower;
  const i = lower.lastIndexOf('.');
  return i <= 0 ? '' : lower.slice(i + 1);
}

export function kindOf(name: string): FileKind {
  const ext = extOf(name);
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx') return 'markdown';
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (ext in CODE_LANGS) return 'code';
  if (TEXT_EXTS.has(ext)) return 'text';
  return 'binary';
}

export function languageOf(name: string): string | undefined {
  return CODE_LANGS[extOf(name)];
}

/** Kinds whose bytes are read and written as UTF-8 text */
export function isTextKind(kind: FileKind): boolean {
  return kind === 'markdown' || kind === 'text' || kind === 'code' || kind === 'html';
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', pdf: 'application/pdf',
};

export function mimeOf(name: string): string {
  return MIME[extOf(name)] ?? 'application/octet-stream';
}
