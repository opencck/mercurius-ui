// JSON an answer, a message or the output of a step carries, indented for reading. Only a whole object or list is
// taken, within a bound of length and of nesting. Strings and numbers are copied as they are written: parsing them and
// writing them again would change a large number and `1.0`.
// spec: brief/client-app.md#json-в-ленте (main repository)

/** characters of a text that is still tried as JSON */
export const JSON_MAX = 200_000;
/** levels of nesting that are still indented */
const DEPTH_MAX = 100;
const INDENT = '  ';

/** The text indented when it is one JSON object or list; null — it is something else, too long or too deep. */
export function prettyJson(text: string, max = JSON_MAX): string | null {
  const src = text.trim();
  if (src.length < 2 || src.length > max || (src[0] !== '{' && src[0] !== '[')) {
    return null;
  }
  try {
    // only the check: the value itself is not used
    JSON.parse(src);
  } catch {
    return null;
  }
  const out: string[] = [];
  let depth = 0;
  let size = 0;
  const put = (piece: string): void => {
    out.push(piece);
    size += piece.length;
  };
  const line = (): void => put('\n' + INDENT.repeat(depth));
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === '"') {
      let end = i + 1;
      while (src[end] !== '"') {
        end += src[end] === '\\' ? 2 : 1;
      }
      put(src.slice(i, end + 1));
      i = end;
    } else if (c === '{' || c === '[') {
      let next = i + 1;
      while (src[next] === ' ' || src[next] === '\n' || src[next] === '\r' || src[next] === '\t') {
        next++;
      }
      if (src[next] === '}' || src[next] === ']') {
        put(c + src[next]!);
        i = next;
      } else {
        if (++depth > DEPTH_MAX) {
          return null;
        }
        put(c);
        line();
      }
    } else if (c === '}' || c === ']') {
      depth--;
      line();
      put(c);
    } else if (c === ',') {
      put(c);
      line();
    } else if (c === ':') {
      put(': ');
    } else if (c !== ' ' && c !== '\n' && c !== '\r' && c !== '\t') {
      put(c);
    }
    if (size > 4 * max) {
      return null;
    }
  }
  return out.join('');
}

/** how many openings of a message are tried as the beginning of JSON */
const TRIES = 20;

/** The line a bracket opened at the end of line `from` closes on; -1 — it does not close within the bound. */
function closingLine(lines: string[], from: number): number {
  let depth = 1;
  let inString = false;
  let size = 0;
  for (let j = from + 1; j < lines.length; j++) {
    const line = lines[j]!;
    size += line.length + 1;
    if (size > JSON_MAX) {
      return -1;
    }
    for (let k = 0; k < line.length; k++) {
      const c = line[k]!;
      if (inString) {
        if (c === '\\') {
          k++;
        } else if (c === '"') {
          inString = false;
        }
      } else if (c === '"') {
        inString = true;
      } else if (c === '{' || c === '[') {
        depth++;
      } else if ((c === '}' || c === ']') && --depth === 0) {
        // the closing bracket ends its line, or the lines are something else
        return line.slice(k + 1).trim() === '' ? j : -1;
      }
    }
    if (inString) {
      // a string of JSON does not go over a line
      return -1;
    }
  }
  return -1;
}

/**
 * The source of a message with the JSON written among its words put into blocks of code: an object or a list that
 * begins at the end of a line and ends on a line of its own (the arguments of a tool on a card). Markdown would draw
 * such lines as one paragraph without the indentation. What is already in a block, and what has not ended yet, stays.
 */
export function fenceJson(src: string): string {
  if (src.length > JSON_MAX || !/[{[][ \t]*\r?\n/.test(src)) {
    return src;
  }
  const lines = src.split('\n');
  const out: string[] = [];
  let fence: string | null = null;
  let tries = 0;
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== null) {
      if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) {
        fence = null;
      }
      out.push(line);
      continue;
    }
    if (mark !== undefined) {
      fence = mark;
      out.push(line);
      continue;
    }
    const text = line.trimEnd();
    const open = text.at(-1);
    if ((open === '{' || open === '[') && tries < TRIES) {
      tries++;
      const end = closingLine(lines, i);
      const pretty = end === -1 ? null : prettyJson(open + '\n' + lines.slice(i + 1, end + 1).join('\n'));
      if (pretty !== null) {
        const before = text.slice(0, -1).trimEnd();
        out.push(...(before === '' ? [] : [before]), '', '```json', pretty, '```', '');
        i = end;
        changed = true;
        continue;
      }
    }
    out.push(line);
  }
  return changed ? out.join('\n') : src;
}
