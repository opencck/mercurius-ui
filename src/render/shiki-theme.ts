// The colours of code: the palette the agent owner gave (Monokai, as Claude Code draws it), the same in both views and
// in both themes of the app — code always lies on black. The only source of colours a token may have.
// spec: brief/client-app.md#код-и-diff (main repository)
import type { ThemeRegistrationRaw } from 'shiki/core';

export const CODE_COLORS = {
  text: '#bfbfbf',
  keyword: '#f92662',
  type: '#49d9ef',
  name: '#a6e221',
  string: '#e6db74',
  number: '#ae81ff',
  comment: '#75715e',
  parameter: '#fd971f',
} as const;

const rule = (scope: string[], foreground: string) => ({ scope, settings: { foreground } });

export const THEME: ThemeRegistrationRaw & { name: string } = {
  name: 'mercurius',
  type: 'dark',
  fg: CODE_COLORS.text,
  bg: '#000000',
  settings: [
    { settings: { foreground: CODE_COLORS.text } },
    rule(['comment', 'punctuation.definition.comment'], CODE_COLORS.comment),
    rule(['string', 'punctuation.definition.string', 'markup.inline.raw', 'markup.fenced_code.block'], CODE_COLORS.string),
    rule(['constant.numeric', 'constant.language', 'constant.character', 'constant.other'], CODE_COLORS.number),
    rule(['keyword', 'storage.modifier', 'entity.name.tag', 'markup.deleted', 'punctuation.definition.list', 'punctuation.definition.markdown'], CODE_COLORS.keyword),
    rule(['storage.type', 'support.type', 'support.class', 'support.function', 'support.constant', 'keyword.control.type', 'variable.language'], CODE_COLORS.type),
    rule([
      'entity.name', 'entity.other.attribute-name', 'entity.other.inherited-class', 'meta.object-literal.key', 'support.type.property-name', 'variable.other.readwrite.alias',
      'markup.inserted', 'markup.heading', 'variable.other.assignment',
    ], CODE_COLORS.name),
    rule(['variable.parameter'], CODE_COLORS.parameter),
    // signs are the colour of the text: what is said stands out, not how it is joined
    rule(['punctuation.separator', 'punctuation.terminator', 'punctuation.definition.block', 'keyword.operator.type.annotation', 'storage.type.function.arrow'], CODE_COLORS.text),
  ],
};
