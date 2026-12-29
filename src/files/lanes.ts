// The lines of branches beside a list of commits: for each row the column of its dot and the lines that come from above,
// go past and leave below. A commit takes the leftmost line that waits for it; its first parent goes on in the same one.
// spec: brief/client-app.md#ветки-и-сравнение (main repository)
import type { GitCommitRow } from '../protocol/index.js';

export type LaneRow = {
  /** the column of the dot */
  at: number;
  /** columns whose lines come from above and end in the dot */
  into: readonly number[];
  /** columns whose lines go past */
  past: readonly number[];
  /** columns below the dot where lines leave it */
  out: readonly number[];
};
/** columns drawn: what lies further is drawn in the last one */
export const MAX_LANES = 12;

export function lanesOf(items: readonly Pick<GitCommitRow, 'hash' | 'parents'>[]): { rows: LaneRow[]; width: number } {
  /** which commit a line waits for */
  const lanes: (string | null)[] = [];
  const seen = new Set<string>();
  let width = 1;
  const free = (): number => {
    const at = lanes.indexOf(null);
    return at === -1 ? lanes.push(null) - 1 : at;
  };
  const rows = items.map((c): LaneRow => {
    seen.add(c.hash);
    const into = lanes.flatMap((h, i) => (h === c.hash ? [i] : []));
    const at = into[0] ?? free();
    const past = lanes.flatMap((h, i) => (h !== null && h !== c.hash ? [i] : []));
    for (const i of into) {
      lanes[i] = null;
    }
    const out: number[] = [];
    c.parents.forEach((parent, n) => {
      // by the dates of commits a parent may stand above: nothing waits for it any more
      if (seen.has(parent)) {
        return;
      }
      let to = lanes.indexOf(parent);
      if (to === -1) {
        to = n === 0 ? at : lanes.findIndex((h, i) => h === null && i !== at);
        to = to === -1 ? lanes.push(null) - 1 : to;
        lanes[to] = parent;
      }
      if (!out.includes(to)) {
        out.push(to);
      }
    });
    width = Math.max(width, lanes.length);
    while (lanes.length > 0 && lanes.at(-1) === null) {
      lanes.pop();
    }
    return { at, into, past, out };
  });
  return { rows, width: Math.min(width, MAX_LANES) };
}
