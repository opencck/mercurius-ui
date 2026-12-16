// The languages of highlighted code: the word after ``` or the name of a file → one of our grammars, and the loader of
// each grammar. Every grammar is a chunk of its own, fetched when the first block of its language is drawn.
// spec: brief/client-app.md#код-и-diff (main repository)
import type { LanguageRegistration } from 'shiki/core';

type Grammar = { default: LanguageRegistration[] };

/** All of them compile on the JavaScript regular expression engine (test/shiki.test.ts): no WebAssembly. */
export const GRAMMARS = {
  bash: () => import('@shikijs/langs/shellscript'),
  // C++ too: its own grammar takes the page most of a second to load
  c: () => import('@shikijs/langs/c'),
  csharp: () => import('@shikijs/langs/csharp'),
  css: () => import('@shikijs/langs/css'),
  diff: () => import('@shikijs/langs/diff'),
  dockerfile: () => import('@shikijs/langs/docker'),
  go: () => import('@shikijs/langs/go'),
  html: () => import('@shikijs/langs/html'),
  ini: () => import('@shikijs/langs/ini'),
  java: () => import('@shikijs/langs/java'),
  javascript: () => import('@shikijs/langs/javascript'),
  json: () => import('@shikijs/langs/json'),
  jsx: () => import('@shikijs/langs/jsx'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  make: () => import('@shikijs/langs/make'),
  markdown: () => import('@shikijs/langs/markdown'),
  nginx: () => import('@shikijs/langs/nginx'),
  php: () => import('@shikijs/langs/php'),
  powershell: () => import('@shikijs/langs/powershell'),
  python: () => import('@shikijs/langs/python'),
  rust: () => import('@shikijs/langs/rust'),
  sql: () => import('@shikijs/langs/sql'),
  toml: () => import('@shikijs/langs/toml'),
  tsx: () => import('@shikijs/langs/tsx'),
  typescript: () => import('@shikijs/langs/typescript'),
  vue: () => import('@shikijs/langs/vue'),
  xml: () => import('@shikijs/langs/xml'),
  yaml: () => import('@shikijs/langs/yaml'),
} satisfies Record<string, () => Promise<Grammar>>;

export type Language = keyof typeof GRAMMARS;

/** other names of a language: what people write after ``` and the endings of files */
const ALIASES: Record<string, Language> = {
  sh: 'bash', shell: 'bash', zsh: 'bash', shellscript: 'bash', console: 'bash',
  'c++': 'c', cpp: 'c', cc: 'c', h: 'c', hpp: 'c', cs: 'csharp', 'c#': 'csharp', scss: 'css', less: 'css', patch: 'diff', docker: 'dockerfile', golang: 'go',
  htm: 'html', svg: 'xml', conf: 'ini', cfg: 'ini', env: 'ini', properties: 'ini', js: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json5: 'json', jsonc: 'json', kt: 'kotlin', kts: 'kotlin', makefile: 'make', mk: 'make', md: 'markdown', ps1: 'powershell', pwsh: 'powershell', ps: 'powershell',
  py: 'python', py3: 'python', rs: 'rust', ts: 'typescript', mts: 'typescript', cts: 'typescript', yml: 'yaml', psql: 'sql', postgresql: 'sql', mysql: 'sql',
};

const named = (word: string): Language | '' => (Object.hasOwn(GRAMMARS, word) ? word as Language : Object.hasOwn(ALIASES, word) ? ALIASES[word]! : '');

/** The grammar for the word after ```, or '' when there is none. */
export function languageOf(info: string): Language | '' {
  return named(info.trim().split(/[\s{,:]/)[0]?.toLowerCase() ?? '');
}

/** The grammar for a file by its name, or ''. */
export function languageOfFile(path: string): Language | '' {
  const name = path.split(/[\\/]/).at(-1)?.toLowerCase() ?? '';
  if (/^(dockerfile|makefile)\b/.test(name)) {
    return name.startsWith('docker') ? 'dockerfile' : 'make';
  }
  if (name.startsWith('.env')) {
    return 'ini';
  }
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : named(name.slice(dot + 1));
}
