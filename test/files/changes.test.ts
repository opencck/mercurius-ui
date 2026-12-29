import { describe, expect, it } from 'vitest';
import { beforeOf, fits, marksOf, parsePatch, pieceOf, splitOf, unifiedOf } from '../../src/files/changes.js';

const lines = (n: number, from = 1): string[] => Array.from({ length: n }, (_, i) => 'l' + (from + i));
/** l1..l20 with l5 changed to two lines, l10 taken away and one line put at the end */
const NEW = [...lines(4), 'new5', 'more5', ...lines(4, 6), ...lines(10, 11), 'end', ''];
const OLD = [...lines(20), ''];
const PATCH = '@@ -2,11 +2,11 @@ f()\n l2\n l3\n l4\n-l5\n+new5\n+more5\n l6\n l7\n l8\n l9\n-l10\n l11\n l12\n@@ -18,3 +18,4 @@\n l18\n l19\n l20\n+end\n';

describe('the changes of a file', () => {
  const changes = parsePatch(PATCH)!;

  it('are told as parts with their places in both texts', () => {
    expect(changes.parts).toEqual([
      { before: 4, after: 4, removed: ['l5'], added: ['new5', 'more5'] },
      { before: 9, after: 10, removed: ['l10'], added: [] },
      { before: 20, after: 20, removed: [], added: ['end'] },
    ]);
    expect([changes.added, changes.removed]).toEqual([3, 2]);
  });

  it('give the old text back from the new one, and only fit the text they were made for', () => {
    expect(fits(changes, NEW)).toBe(true);
    expect(beforeOf(NEW, changes)).toEqual(OLD);
    expect(fits(changes, ['x', ...NEW])).toBe(false);
    expect(fits(changes, NEW.slice(0, 5))).toBe(false);
  });

  it('mark the lines of the new text', () => {
    expect([...marksOf(changes, NEW.length)]).toEqual([[4, 'modified'], [5, 'modified'], [10, 'deleted'], [20, 'added']]);
  });

  it('stand as one text with what was removed put between its lines, the rest folded', () => {
    const one = unifiedOf(NEW, changes);
    expect([...one.tints]).toEqual([[4, 'added'], [5, 'added'], [20, 'added']]);
    expect(one.blocks.map(b => [b.before, 'lines' in b ? b.lines.map(l => [l.text, l.no]) : null])).toEqual([[4, [['l5', 5]]], [10, [['l10', 10]]]]);
    expect(one.folds).toEqual([{ from: 13, to: 17 }]);
    const far = [...lines(30), 'x', ''];
    expect(unifiedOf(far, parsePatch('@@ -28,3 +28,4 @@\n l28\n l29\n l30\n+x\n')!).folds).toEqual([{ from: 0, to: 27 }]);
  });

  it('stand side by side row against row', () => {
    const { left, right } = splitOf(NEW, changes);
    const rows = (count: number, blocks: { [k: string]: unknown }[]): number => count + blocks.reduce((n, b) => n + Number(b.space), 0);
    expect(left.lines).toEqual(OLD);
    expect(rows(left.lines.length, left.blocks)).toBe(rows(right.lines.length, right.blocks));
    expect([...left.tints]).toEqual([[4, 'removed'], [9, 'removed']]);
    expect(left.blocks).toMatchObject([{ before: 5, space: 1 }, { before: 20, space: 1 }]);
    expect(right.blocks).toMatchObject([{ before: 10, space: 1 }]);
    expect(left.folds).toHaveLength(right.folds.length);
  });

  it('are read at the edges: a new file, an emptied one, CRLF, no break at the end', () => {
    const made = parsePatch('@@ -0,0 +1,2 @@\n+a\n+b\n')!;
    expect(fits(made, ['a', 'b', ''])).toBe(true);
    expect(beforeOf(['a', 'b', ''], made)).toEqual(['']);
    const emptied = parsePatch('@@ -1,2 +0,0 @@\n-a\n-b\n')!;
    expect(beforeOf([''], emptied)).toEqual(['a', 'b', '']);
    expect([...marksOf(emptied, 1)]).toEqual([[0, 'deleted']]);
    const crlf = parsePatch('@@ -1 +1 @@\n-a\r\n+b\r\n\\ No newline at end of file\n')!;
    expect(fits(crlf, ['b'])).toBe(true);
    expect(crlf.parts[0]!.removed).toEqual(['a']);
  });

  it('that lie about their places are not believed', () => {
    expect(parsePatch('@@ -9,1 +9,1 @@\n-a\n+b\n@@ -1,1 +1,1 @@\n-c\n+d\n')).toBeNull();
    expect(parsePatch('no patch')).toBeNull();
    const huge = parsePatch('@@ -1,1 +999999999,1 @@\n-a\n+b\n')!;
    expect(fits(huge, ['b'])).toBe(false);
  });

  it('stand alone when the whole text is not there: the pieces with their own numbers', () => {
    const p = pieceOf(changes);
    expect(p.lines.slice(0, 5)).toEqual(['l2', 'l3', 'l4', 'new5', 'more5']);
    expect(p.numberOf(3)).toBe(5);
    expect(p.starts).toEqual([3, 9, 14]);
    expect(p.blocks.filter(b => 'space' in b)).toHaveLength(1);
  });

  it('takes the mark of the encoding for no change of the first line', () => {
    const got = parsePatch('@@ -1,2 +1,2 @@\n \ufeffa\n-b\n+c\n')!;
    expect(fits(got, ['a', 'c', ''])).toBe(true);
  });
});
