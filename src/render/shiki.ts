// Highlighted code as lines of coloured pieces of text: Shiki's core with our theme, the JavaScript engine (nothing is
// compiled from WebAssembly) and grammars that load when they are needed. The code comes from a model and from other
// people: it stays text, a colour comes from our theme only, and the length of a block, of a line and the time on a
// line are bounded, for grammars are regular expressions. Blocks are done one at a time between frames; what was done
// is kept, so a message scrolled back or opened in the other view is drawn coloured at once.
// spec: brief/client-app.md#код-и-diff (main repository)
// ref: references/hermes-agent/apps/desktop/src/components/chat/shiki-highlighter.tsx@e96221fa:L52-L130 — пределы, ленивый кусок с одним повтором, запасной показ текстом; отступление: ядро без полного набора и движок без WASM
// ref: references/hermes-agent/apps/desktop/src/components/chat/shiki-block.tsx@e96221fa:L13-L31 — готовый результат хранится по языку и тексту
import type { GrammarState, HighlighterCore } from 'shiki/core';
import { GRAMMARS, type Language } from './languages.js';
import { ROLE_OF, THEME, type TokenRole } from './shiki-theme.js';

/** A piece of a line; without a role — plain text. */
export type Token = { text: string; role?: TokenRole };

/** Longer code is shown plain. */
export const MAX_HIGHLIGHT = 20_000;
export const MAX_HIGHLIGHT_LINES = 1000;
const MAX_LINE = 2000;
/** ms a grammar may spend on one line; the first line of a language also compiles its expressions */
const LINE_TIME = 500;
/** ms of work between two frames */
const SLICE = 12;
/** ms of work a whole block may take: code written to be slow is shown plain, and is not tried again */
const BLOCK_TIME = 3000;
const KEPT_BLOCKS = 300;
const KEPT_TEXT = 4 * 1024 * 1024;

const kept = new Map<string, Token[][]>();
let keptText = 0;
const pending = new Map<string, Promise<Token[][] | null>>();

const keyOf = (code: string, language: string): string => language + '\n' + code;

let core: Promise<HighlighterCore> | null = null;
function highlighter(): Promise<HighlighterCore> {
  core ??= Promise.all([import('shiki/core'), import('shiki/engine/javascript')])
    .then(([c, e]) => c.createHighlighterCore({ themes: [THEME], langs: [], engine: e.createJavaScriptRegexEngine({ forgiving: true }) }))
    .catch((e: unknown) => {
      core = null;
      throw e;
    });
  return core;
}

const loaded = new Map<Language, Promise<void>>();
function grammar(hl: HighlighterCore, language: Language): Promise<void> {
  let at = loaded.get(language);
  if (at === undefined) {
    const load = GRAMMARS[language];
    // one more try: a chunk may fail in passing
    at = load().catch(() => load()).then(m => hl.loadLanguage(m.default));
    loaded.set(language, at);
    at.catch(() => loaded.delete(language));
  }
  return at;
}

const pause = (): Promise<void> => new Promise((done) => {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => done(), { timeout: 200 });
  } else {
    setTimeout(done, 0);
  }
});

/** one block at a time: a screen full of code does not hold a frame */
let turn: Promise<unknown> = Promise.resolve();

class TooSlow extends Error {}
/** blocks that took too long */
const refused = new Set<string>();

/** ms of work a whole file may take: what is left after it stays plain */
const FILE_TIME = 20_000;

/** Colours line after line between frames; the state of the grammar goes on from a line to the next. */
async function* paint(lines: readonly string[], language: Language, limit: number): AsyncGenerator<{ tokens: Token[]; pause: boolean }> {
  const hl = await highlighter();
  await grammar(hl, language);
  let state: GrammarState | undefined;
  let spent = 0;
  let slice = Infinity;
  for (const line of lines) {
    const rested = slice > SLICE;
    if (rested) {
      await pause();
      slice = 0;
    }
    const from = performance.now();
    const part = hl.codeToTokensBase(line, {
      lang: language === 'bash' ? 'shellscript' : language === 'dockerfile' ? 'docker' : language, theme: THEME.name,
      tokenizeMaxLineLength: MAX_LINE, tokenizeTimeLimit: LINE_TIME, ...(state === undefined ? {} : { grammarState: state }),
    });
    state = hl.getLastGrammarState(part);
    const took = performance.now() - from;
    slice += took;
    spent += took;
    yield { pause: rested, tokens: (part[0] ?? []).map((t) => {
      const role = t.color === undefined ? undefined : ROLE_OF.get(t.color.toLowerCase());
      return role === undefined ? { text: t.content } : { text: t.content, role };
    }) };
    if (spent > limit) {
      throw new TooSlow();
    }
  }
}

async function tokenize(code: string, language: Language): Promise<Token[][]> {
  const out: Token[][] = [];
  for await (const { tokens } of paint(code.split('\n'), language, BLOCK_TIME)) {
    out.push(tokens);
  }
  return out;
}

/**
 * The colours of a whole file as they are done: `part` is told the lines coloured so far, from the first one on. A
 * file is longer than a block of a message, so it is neither kept nor put in the turn of the blocks. Returns a stop.
 */
export function colourFile(lines: readonly string[], language: Language | '', part: (done: readonly Token[][]) => void): () => void {
  let going = language !== '';
  const done: Token[][] = [];
  let told = 0;
  const run = async (): Promise<void> => {
    for await (const { tokens, pause } of paint(lines, language as Language, FILE_TIME)) {
      if (!going) {
        return;
      }
      // the first screen at once, then about ten times a second
      if (pause && done.length > 0 && (told === 0 || performance.now() - told > 100)) {
        told = performance.now();
        part(done);
      }
      done.push(tokens);
    }
  };
  if (going) {
    void run().catch(() => undefined).then(() => {
      if (going && done.length > 0) {
        part(done);
      }
    });
  }
  return () => {
    going = false;
  };
}

function keep(key: string, tokens: Token[][]): void {
  kept.set(key, tokens);
  keptText += key.length;
  while (kept.size > KEPT_BLOCKS || (keptText > KEPT_TEXT && kept.size > 1)) {
    const oldest = kept.keys().next().value!;
    kept.delete(oldest);
    keptText -= oldest.length;
  }
}

/** The tokens of a block done before; undefined — it was not, or it was let go. */
export function cachedTokens(code: string, language: Language | ''): Token[][] | undefined {
  const key = keyOf(code, language);
  const hit = kept.get(key);
  if (hit !== undefined) {
    kept.delete(key);
    kept.set(key, hit);
  }
  return hit;
}

/** The lines of the code coloured; null — show it plain: no such language, too long, or the grammar did not load. */
export function tokensOf(code: string, language: Language | ''): Promise<Token[][] | null> {
  if (language === '' || code.length > MAX_HIGHLIGHT || code.split('\n').length > MAX_HIGHLIGHT_LINES) {
    return Promise.resolve(null);
  }
  const hit = cachedTokens(code, language);
  if (hit !== undefined) {
    return Promise.resolve(hit);
  }
  const key = keyOf(code, language);
  if (refused.has(key)) {
    return Promise.resolve(null);
  }
  let at = pending.get(key);
  if (at === undefined) {
    at = turn.then(() => tokenize(code, language)).then((tokens) => {
      keep(key, tokens);
      return tokens;
    }, (e: unknown) => {
      if (e instanceof TooSlow && refused.size < KEPT_BLOCKS) {
        refused.add(key);
      }
      return null;
    }).finally(() => pending.delete(key));
    turn = at;
    pending.set(key, at);
  }
  return at;
}
