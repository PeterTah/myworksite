import hljs from 'highlight.js/lib/common';
import { extraLanguages } from '@/lib/code-languages';

// Shared highlight.js instance: the common set plus the extra languages notes use
for (const [name, lang] of Object.entries(extraLanguages)) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, lang);
}

export default hljs;
