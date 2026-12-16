// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CODE_COLORS } from '../../src/render/shiki-theme.js';

const css = readFileSync(new URL('../../src/theme/console.css', import.meta.url), 'utf8');
const color = (name: string): string => new RegExp(`--c-${name}: (#[0-9a-f]{6});`).exec(css)![1]!;
const light = (hex: string): number => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string): number => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

// DESIGN.md Console — the palette the agent owner gave; text is readable on what it lies on
describe('the palette of the console', () => {
  it('is the one given', () => {
    expect(['bg', 'strong', 'text', 'dim', 'system', 'system2', 'status', 'ok', 'del-bg', 'del', 'add-bg', 'add'].map(color)).toEqual([
      '#000000', '#ffffff', '#bfbfbf', '#5f5f5f', '#ffc104', '#00cccc', '#ef9070', '#4eba48', '#3d0100', '#dc5a5a', '#022800', '#50c850',
    ]);
  });

  it('keeps text readable; a placeholder, a number of a line and a comment are quieter on purpose', () => {
    const pairs: [string, string, number][] = [
      ...['strong', 'text', 'quiet', 'system', 'system2', 'status', 'ok', 'error', 'path'].map((c): [string, string, number] => [color(c), color('bg'), 4.5]),
      [color('strong'), color('request'), 4.5], [color('strong'), color('del-bg'), 4.5], [color('strong'), color('add-bg'), 4.5],
      [color('del'), color('del-bg'), 4], [color('add'), color('add-bg'), 4.5],
      ...Object.entries(CODE_COLORS).map(([k, c]): [string, string, number] => [c, color('bg'), k === 'comment' ? 4 : 4.5]),
      [color('dim'), color('bg'), 3],
    ];
    for (const [a, b, least] of pairs) {
      expect(contrast(a, b), a + ' on ' + b).toBeGreaterThanOrEqual(least);
    }
  });
});
