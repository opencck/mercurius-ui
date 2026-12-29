// The colours of a text that was just changed: the lines that stayed keep theirs, a line that was typed in keeps the
// colours of its ends, and what is new between them takes the colour of what stands before it. The whole is coloured
// again a moment later; until then nothing on the screen blinks.
// spec: brief/client-app.md#правка-файлов (main repository)
import type { Token } from '../render/shiki.js';

const textOf = (tokens: readonly Token[]): string => tokens.map(t => t.text).join('');

/** The part of the tokens between two offsets. */
function cut(tokens: readonly Token[], from: number, to: number): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const t of tokens) {
    const text = t.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (text !== '') {
      out.push({ ...t, text });
    }
    at += t.text.length;
  }
  return out;
}

export function carriedLine(line: string, was: readonly Token[]): Token[] {
  const old = textOf(was);
  const most = Math.min(line.length, old.length);
  let head = 0;
  while (head < most && line[head] === old[head]) {
    head++;
  }
  let tail = 0;
  while (tail < most - head && line[line.length - 1 - tail] === old[old.length - 1 - tail]) {
    tail++;
  }
  const middle = line.slice(head, line.length - tail);
  const before = cut(was, 0, head);
  return [...before, ...(middle === '' ? [] : [{ ...(before.at(-1) ?? {}), text: middle }]), ...cut(was, old.length - tail, old.length)];
}

/** `colours` — of the first lines of the old text, as many as were done. */
export function carriedColours(was: readonly string[], now: readonly string[], colours: readonly Token[][]): readonly Token[][] {
  const most = Math.min(was.length, now.length);
  let head = 0;
  while (head < most && was[head] === now[head]) {
    head++;
  }
  if (colours.length <= head) {
    return colours;
  }
  let tail = 0;
  while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) {
    tail++;
  }
  const middle = now.slice(head, now.length - tail).map((line, i) => carriedLine(line, head + i < was.length - tail ? colours[head + i] ?? [] : []));
  return [...colours.slice(0, head), ...middle, ...colours.slice(was.length - tail)];
}
