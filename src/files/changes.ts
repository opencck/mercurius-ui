// The changes of a file as they are drawn: a patch of git read into the parts that changed, and from them the old text,
// the marks beside the numbers, one text with what was removed between its lines, and two texts row against row. The
// patch and the text come apart, so the changes are drawn over a text only when every line of them stands in it.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
// ref: clients/ui/packages/editor/references/codemirror-merge/src/unified.ts@3bc2693 — удалённое стоит вставкой между строками нового текста; отступление: части приходят от git, а не считаются сравнением текстов
// ref: references/hermes-agent/apps/desktop/src/components/chat/diff-lines.tsx@e96221fa:L13-L60 — разбор в строки с номерами по @@
import type { Block, Fold } from '@opencck/mercurius-editor';

/** Lines `before…` of the old text became lines `after…` of the new one; counted from 0. */
export type Part = { before: number; after: number; removed: string[]; added: string[] };
type Hunk = { before: number; after: number; lines: { sign: ' ' | '+' | '-'; text: string }[] };
export type Changes = { hunks: Hunk[]; parts: Part[]; added: number; removed: number };
export type Tint = 'added' | 'removed' | 'changed';
export type Shown = { lines: readonly string[]; tints: Map<number, Tint>; blocks: Block[]; folds: Fold[] };

/** lines left in sight around a change; a shorter run between two changes is not folded */
const AROUND = 3;
const LEAST = 4;

const HUNK = /^@@ -(\d{1,9})(?:,(\d{1,9}))? \+(\d{1,9})(?:,(\d{1,9}))? @@/;
/** where a hunk begins, from 0; with no lines on a side git names the line before */
const startOf = (line: string, count: string | undefined): number => Number(line) - (count === '0' ? 0 : 1);

/** Reads a patch of one file from its first `@@`; null — it is none, or its pieces do not follow one another. */
export function parsePatch(patch: string): Changes | null {
  const out: Changes = { hunks: [], parts: [], added: 0, removed: 0 };
  let hunk: Hunk | null = null;
  let part: Part | null = null;
  let [before, after] = [0, 0];
  for (const raw of patch.replace(/\n$/, '').split('\n')) {
    const at = HUNK.exec(raw);
    if (at !== null) {
      const next = { before: startOf(at[1]!, at[2]), after: startOf(at[3]!, at[4]), lines: [] };
      if (next.before < before || next.after < after) {
        return null;
      }
      [before, after] = [next.before, next.after];
      out.hunks.push(next);
      hunk = next;
      part = null;
      continue;
    }
    if (raw.startsWith('\\')) {
      continue;
    }
    const sign = raw[0] ?? ' ';
    if (hunk === null || (sign !== ' ' && sign !== '+' && sign !== '-')) {
      return null;
    }
    // the mark of the encoding at the start of a file is no part of its first line, as in the text on the screen
    const text = raw.slice(before === 0 || after === 0 ? 1 + Number(raw.charCodeAt(1) === 0xfeff) : 1).replace(/\r$/, '');
    hunk.lines.push({ sign, text });
    if (sign === ' ') {
      part = null;
      before++;
      after++;
      continue;
    }
    if (part === null) {
      part = { before, after, removed: [], added: [] };
      out.parts.push(part);
    }
    if (sign === '-') {
      part.removed.push(text);
      out.removed++;
      before++;
    } else {
      part.added.push(text);
      out.added++;
      after++;
    }
  }
  return out.parts.length === 0 ? null : out;
}

/** Whether every line the changes tell of the new text stands in it at its place. */
export function fits(changes: Changes, lines: readonly string[]): boolean {
  return changes.hunks.every((h) => {
    let at = h.after;
    return h.lines.every(l => l.sign === '-' || lines[at++] === l.text) && h.after <= lines.length;
  });
}

/** The old text, from the new one that the changes fit. */
export function beforeOf(lines: readonly string[], changes: Changes): string[] {
  const out: string[] = [];
  let at = 0;
  const upTo = (end: number): void => {
    for (; at < end; at++) {
      out.push(lines[at]!);
    }
  };
  for (const p of changes.parts) {
    upTo(p.after);
    p.removed.forEach(l => out.push(l));
    at = p.after + p.added.length;
  }
  upTo(lines.length);
  return out;
}

/** spec: brief/client-app.md#вкладка-файла-и-редактор (main repository) — пометки изменений */
export function marksOf(changes: Changes, count: number): Map<number, 'added' | 'modified' | 'deleted'> {
  const out = new Map<number, 'added' | 'modified' | 'deleted'>();
  for (const p of changes.parts) {
    if (p.added.length === 0) {
      const at = Math.min(p.after, count - 1);
      if (!out.has(at)) {
        out.set(at, 'deleted');
      }
    }
    p.added.forEach((_, i) => out.set(p.after + i, p.removed.length > 0 ? 'modified' : 'added'));
  }
  return out;
}

/** The part a mark of a line stands for. */
export const partAt = (changes: Changes, line: number, count: number): Part | undefined =>
  changes.parts.find(p => (p.added.length === 0 ? Math.min(p.after, count - 1) === line : line >= p.after && line < p.after + p.added.length));

/** What was removed by a part, to stand before the lines that came in its place. */
export const removedBlock = (p: Part): Block => ({ before: p.after, key: String(p.before), lines: p.removed.map((text, i) => ({ text, no: p.before + i + 1 })) });

/** The lines far from every change, in the new text. */
function foldsOf(changes: Changes, count: number): Fold[] {
  const out: Fold[] = [];
  let from = 0;
  for (const p of [...changes.parts, null]) {
    const to = p === null ? count : Math.max(0, p.after - AROUND);
    if (to - from >= LEAST) {
      out.push({ from, to });
    }
    from = p === null ? count : Math.min(count, p.after + p.added.length + AROUND);
  }
  return out;
}

const tinted = (at: number, count: number, tint: Tint): [number, Tint][] => Array.from({ length: count }, (_, i) => [at + i, tint]);

export function unifiedOf(lines: readonly string[], changes: Changes): Shown {
  return {
    lines, tints: new Map(changes.parts.flatMap(p => tinted(p.after, p.added.length, 'added'))),
    blocks: changes.parts.filter(p => p.removed.length > 0).map(removedBlock), folds: foldsOf(changes, lines.length),
  };
}

/** Two texts of one height: where one side has fewer lines, empty space stands. The folds go in pairs. */
export function splitOf(lines: readonly string[], changes: Changes): { left: Shown; right: Shown } {
  const space = (before: number, key: number, n: number): Block[] => (n > 0 ? [{ before, key: String(key), space: n }] : []);
  const folds = foldsOf(changes, lines.length);
  const shiftAt = (line: number): number => changes.parts.reduce((n, p) => (p.after < line ? n + p.removed.length - p.added.length : n), 0);
  return {
    left: {
      lines: beforeOf(lines, changes), tints: new Map(changes.parts.flatMap(p => tinted(p.before, p.removed.length, 'removed'))),
      blocks: changes.parts.flatMap((p, i) => space(p.before + p.removed.length, i, p.added.length - p.removed.length)),
      folds: folds.map(({ from, to }) => ({ from: from + shiftAt(from), to: to + shiftAt(from) })),
    },
    right: {
      lines, tints: new Map(changes.parts.flatMap(p => tinted(p.after, p.added.length, 'added'))),
      blocks: changes.parts.flatMap((p, i) => space(p.after + p.added.length, i, p.removed.length - p.added.length)), folds,
    },
  };
}

/** The pieces alone, with the numbers of the new text: the whole of it is not at hand. */
export function pieceOf(changes: Changes): Shown & { numberOf: (line: number) => number | string; starts: number[] } {
  const lines: string[] = [];
  const numbers: number[] = [];
  const tints = new Map<number, Tint>();
  const blocks: Block[] = [];
  const starts: number[] = [];
  changes.hunks.forEach((h, i) => {
    if (i > 0) {
      blocks.push({ before: lines.length, key: 'gap' + String(i), space: 1 });
    }
    let [before, after] = [h.before, h.after];
    let removed: { text: string; no: number }[] = [];
    let changed = false;
    const put = (): void => {
      if (removed.length > 0) {
        blocks.push({ before: lines.length, key: String(removed[0]!.no), lines: removed });
        removed = [];
      }
    };
    for (const l of h.lines) {
      if (l.sign !== ' ' && !changed) {
        starts.push(lines.length);
      }
      changed = l.sign !== ' ';
      if (l.sign === '-') {
        removed.push({ text: l.text, no: ++before });
        continue;
      }
      put();
      if (l.sign === '+') {
        tints.set(lines.length, 'added');
      } else {
        before++;
      }
      lines.push(l.text);
      numbers.push(++after);
    }
    put();
  });
  return { lines, tints, blocks, folds: [], starts, numberOf: line => numbers[line] ?? '' };
}
