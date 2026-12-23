// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A transition of any length, however short, starts from the size before: the tiling measured a pane in the frame its
// group grew in, got the old height and kept it, so a console opened from the chat view was a strip of 70 pixels.
it('has no transition at all where less motion is asked for', () => {
  const css = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');
  const rule = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  expect(/transition-duration: ([^;]+);/.exec(rule)?.[1]).toBe('0s !important');
});
