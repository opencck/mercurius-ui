// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CODE_COLORS } from '../../src/render/shiki-theme.js';
import type { Palette } from '../../src/settings/index.js';

const css = readFileSync(new URL('../../src/theme/console.css', import.meta.url), 'utf8');
/** the block of values of a palette: the light one is what there is without a name */
const block = (theme: Palette): string => {
  const at = theme === 'light' ? css.indexOf('.m-console, .m-code, .m-dockview {') : css.indexOf(`[data-palette='${theme}'] :is(.m-console, .m-code, .m-dockview) {`);
  expect(at, theme).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf('}', at));
};
const value = (theme: Palette, name: string): string => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(block(theme))![1]!;
const light = (hex: string): number => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string): number => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
const GIVEN = ['bg', 'strong', 'text', 'dim', 'system', 'system2', 'status', 'ok', 'del-bg', 'del', 'add-bg', 'add'];

// DESIGN.md Console — the dark palette is the one the agent owner gave, the light one is its own; text is readable on
// what it lies on in both
describe('the palette of the console', () => {
  it('is the one given when black, the ground of the app when dark, its own when light', () => {
    expect(GIVEN.map(c => value('black', 'c-' + c))).toEqual([
      '#000000', '#ffffff', '#bfbfbf', '#5f5f5f', '#ffc104', '#00cccc', '#ef9070', '#4eba48', '#3d0100', '#dc5a5a', '#022800', '#50c850',
    ]);
    expect(value('light', 'c-bg')).toBe('#ffffff');
    expect(GIVEN.filter(c => value('light', 'c-' + c) === value('black', 'c-' + c))).toEqual([]);
    const app = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');
    const night = app.slice(app.indexOf('\n.dark {'));
    for (const [mine, theirs] of [['bg', 'bg'], ['strong', 'text-highlighted'], ['text', 'text'], ['quiet', 'text-muted'], ['line', 'border']] as const) {
      expect(value('dark', 'c-' + mine), mine).toBe(new RegExp(`--ui-${theirs}: (#[0-9a-f]{6});`).exec(night)![1]);
    }
  });

  it('lets what is pointed at and what is chosen stand out from the ground in the light theme', () => {
    const app = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');
    const root = app.slice(app.indexOf(':root {'), app.indexOf('}', app.indexOf(':root {')));
    const of = (name: string): string => new RegExp(`--ui-${name}: (#[0-9a-f]{6});`).exec(root)![1]!;
    expect(contrast(of('bg-elevated'), of('bg'))).toBeGreaterThanOrEqual(1.25);
    expect(contrast(of('text-muted'), of('bg-elevated'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(of('text-dimmed'), of('bg-elevated'))).toBeGreaterThanOrEqual(3.5);
    expect(contrast(value('light', 'c-raised-bg'), value('light', 'c-bg'))).toBeGreaterThanOrEqual(1.25);
    expect(contrast(value('light', 'c-quiet'), value('light', 'c-raised-bg'))).toBeGreaterThanOrEqual(4.5);
  });

  it('has a black theme of the app: pure black, text readable on its surfaces', () => {
    const app = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');
    const at = app.indexOf(".dark[data-theme='black'] {");
    const black = app.slice(at, app.indexOf('}', at));
    const of = (name: string): string => new RegExp(`--ui-${name}: (#[0-9a-f]{6});`).exec(black)![1]!;
    expect(of('bg')).toBe('#000000');
    expect(contrast(of('bg-elevated'), of('bg'))).toBeGreaterThanOrEqual(1.15);
    for (const text of ['text', 'text-highlighted', 'text-muted']) {
      expect(contrast(of(text), of('bg-accented')), text).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(of('text-dimmed'), of('bg-elevated'))).toBeGreaterThanOrEqual(3);
  });

  it('gives code the colours of the theme by the role of a piece', () => {
    for (const theme of ['light', 'dark', 'black'] as const) {
      for (const [role, hex] of Object.entries(CODE_COLORS[theme])) {
        expect(value(theme, role === 'text' ? 'c-text' : 's-' + role), theme + ' ' + role).toBe(hex);
      }
    }
    expect(css).toMatch(/\.m-s-keyword \{ color: var\(--s-keyword\); \}/);
  });

  it.each(['light', 'dark', 'black'] as const)('keeps text readable in the %s palette; a placeholder, a number of a line and a comment are quieter on purpose', (theme) => {
    const color = (name: string): string => value(theme, 'c-' + name);
    const pairs: [string, string, number][] = [
      ...['strong', 'text', 'quiet', 'system', 'system2', 'status', 'ok', 'error', 'path'].map((c): [string, string, number] => [color(c), color('bg'), 4.5]),
      [color('strong'), color('request'), 4.5], [color('strong'), color('del-bg'), 4.5], [color('strong'), color('add-bg'), 4.5],
      [color('del'), color('del-bg'), 4], [color('add'), color('add-bg'), 4.5],
      ...Object.entries(CODE_COLORS[theme]).map(([k, c]): [string, string, number] => [c, color('bg'), k === 'comment' ? 4 : 4.5]),
      [color('dim'), color('bg'), 3],
    ];
    for (const [a, b, least] of pairs) {
      expect(contrast(a, b), a + ' on ' + b).toBeGreaterThanOrEqual(least);
    }
  });
});
