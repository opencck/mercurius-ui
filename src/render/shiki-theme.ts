// The colours of code, the same in both views, by the palette of the console: black — the one the agent owner gave
// (Monokai, as Claude Code draws it), dark — for the ground of the dark theme, light. A piece of code is given a role,
// never a colour: the palette colours the role (`--s-*` in console.css, kept equal to these by a test), so a change of
// it recounts nothing.
// spec: brief/client-app.md#код-и-diff (main repository)
import type { ThemeRegistrationRaw } from 'shiki/core';

export type TokenRole = 'keyword' | 'type' | 'name' | 'string' | 'number' | 'comment' | 'parameter';

export const CODE_COLORS: Readonly<Record<'black' | 'dark' | 'light', Readonly<Record<TokenRole | 'text', string>>>> = {
  black: {
    text: '#bfbfbf',
    keyword: '#f92662',
    type: '#49d9ef',
    name: '#a6e221',
    string: '#e6db74',
    number: '#ae81ff',
    comment: '#75715e',
    parameter: '#fd971f',
  },
  dark: {
    text: '#c3cfdb',
    keyword: '#f7608a',
    type: '#5cd3e8',
    name: '#a9d85a',
    string: '#e4d27a',
    number: '#b493ff',
    comment: '#76859a',
    parameter: '#f5a04a',
  },
  light: {
    text: '#3b3b3b',
    keyword: '#c4155a',
    type: '#0b7285',
    name: '#4a7300',
    string: '#8a6200',
    number: '#7446c9',
    comment: '#7d7964',
    parameter: '#b05200',
  },
};

/** the colours the grammar is asked with: only a way to tell the roles apart */
const ASKED = CODE_COLORS.black;

/** The role a colour of the theme stands for; a colour that is none of them — plain text. */
export const ROLE_OF: ReadonlyMap<string, TokenRole> = new Map(
  (Object.entries(ASKED) as [TokenRole | 'text', string][]).filter((e): e is [TokenRole, string] => e[0] !== 'text').map(([role, hex]) => [hex, role]),
);

const rule = (scope: string[], foreground: string) => ({ scope, settings: { foreground } });

export const THEME: ThemeRegistrationRaw & { name: string } = {
  name: 'mercurius',
  type: 'dark',
  fg: ASKED.text,
  bg: '#000000',
  settings: [
    { settings: { foreground: ASKED.text } },
    rule(['comment', 'punctuation.definition.comment'], ASKED.comment),
    rule(['string', 'punctuation.definition.string', 'markup.inline.raw', 'markup.fenced_code.block'], ASKED.string),
    rule(['constant.numeric', 'constant.language', 'constant.character', 'constant.other'], ASKED.number),
    rule(['keyword', 'storage.modifier', 'entity.name.tag', 'markup.deleted', 'punctuation.definition.list', 'punctuation.definition.markdown'], ASKED.keyword),
    rule(['storage.type', 'support.type', 'support.class', 'support.function', 'support.constant', 'keyword.control.type', 'variable.language'], ASKED.type),
    rule([
      'entity.name', 'entity.other.attribute-name', 'entity.other.inherited-class', 'meta.object-literal.key', 'support.type.property-name', 'variable.other.readwrite.alias',
      'markup.inserted', 'markup.heading', 'variable.other.assignment',
    ], ASKED.name),
    rule(['variable.parameter'], ASKED.parameter),
    // signs are the colour of the text: what is said stands out, not how it is joined
    rule(['punctuation.separator', 'punctuation.terminator', 'punctuation.definition.block', 'keyword.operator.type.annotation', 'storage.type.function.arrow'], ASKED.text),
  ],
};
