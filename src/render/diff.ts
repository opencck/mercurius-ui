// A unified diff as lines to draw: what was taken out, what was put in and what stayed, each with its number in the
// old and the new file. The headers of git are not lines of a file: the path is taken from them and they go.
// spec: brief/client-app.md#код-и-diff (main repository)
// ref: references/hermes-agent/apps/desktop/src/components/chat/diff-lines.tsx@e96221fa:L13-L60 — разбор в строки с номерами по @@; отступление: несколько файлов в одном diff, знак и номер вместо полосы
export type DiffKind = 'add' | 'remove' | 'context' | 'gap';
/** `gap` — lines of the file between two pieces are not shown here */
export type DiffLine = { kind: DiffKind; text: string; oldNo?: number; newNo?: number };
export type DiffFile = { path: string | null; lines: DiffLine[]; added: number; removed: number };

/** lines of a diff that are drawn as one; a longer text is ordinary code: a piece of a patch must not look whole */
export const MAX_DIFF_LINES = 2000;

const HUNK = /^@@ -(\d{1,9})(?:,\d{1,9})? \+(\d{1,9})(?:,\d{1,9})? @@/;

function pathOf(raw: string): string | null {
  const p = raw.split('\t')[0]!.trim().replace(/^"(.*)"$/, '$1');
  return p === '' || p === '/dev/null' ? null : p.replace(/^[ab]\//, '');
}

/** The files of a diff; a text without a single changed line gives []: it is drawn as ordinary code. */
export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let oldNo: number | null = null;
  let newNo: number | null = null;
  let inHunk = false;
  const begin = (path: string | null): DiffFile => {
    const f: DiffFile = { path, lines: [], added: 0, removed: 0 };
    files.push(f);
    oldNo = newNo = null;
    inHunk = false;
    return f;
  };
  const lines = text.replace(/\n$/, '').split('\n');
  if (lines.length > MAX_DIFF_LINES) {
    return [];
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, '');
    if (line.startsWith('diff --git ')) {
      file = begin(pathOf(/ b\/(.+)$/.exec(line)?.[1] ?? ''));
      continue;
    }
    if (line.startsWith('--- ') && lines[i + 1]?.startsWith('+++ ') === true) {
      const old = pathOf(line.slice(4));
      const path = pathOf(lines[i + 1]!.replace(/\r$/, '').slice(4)) ?? old;
      if (file === null || file.lines.length > 0) {
        file = begin(path);
      } else {
        file.path = path ?? file.path;
      }
      i += 1;
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk !== null) {
      file ??= begin(null);
      if (file.lines.length > 0) {
        file.lines.push({ kind: 'gap', text: '' });
      }
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      inHunk = true;
      continue;
    }
    if (line.startsWith('\\ No newline') || (!inHunk && /^(index |new file mode|deleted file mode|old mode|new mode|similarity index|rename (from|to)|Binary files )/.test(line))) {
      continue;
    }
    file ??= begin(null);
    const kind: DiffKind = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : 'context';
    const body = kind === 'context' ? line.replace(/^ /, '') : line.slice(1);
    file.lines.push({
      kind, text: body, ...(kind !== 'add' && oldNo !== null ? { oldNo } : {}), ...(kind !== 'remove' && newNo !== null ? { newNo } : {}),
    });
    if (kind === 'add') {
      file.added += 1;
    } else if (kind === 'remove') {
      file.removed += 1;
    }
    oldNo = oldNo === null || kind === 'add' ? oldNo : oldNo + 1;
    newNo = newNo === null || kind === 'remove' ? newNo : newNo + 1;
  }
  return files.filter(f => f.added + f.removed > 0);
}
