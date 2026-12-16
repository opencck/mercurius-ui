// Which steps of a turn the console shows as lines and which as one line for several. What needs attention is always a
// line: a step that runs, one that failed. Steps that ended well and stand side by side go into one line; while the
// turn goes on the last two of them stay lines, so the feed does not jump under the eyes.
// spec: brief/client-app.md#шаги-в-консоли (main repository)
import type { Step } from '../state/index.js';

export type StepRow = { kind: 'step'; step: Step } | { kind: 'fold'; id: string; steps: Step[] };

/** finished steps kept as lines while the turn goes on */
const KEPT = 2;

export function stepRows(steps: Step[], live: boolean): StepRow[] {
  const out: StepRow[] = [];
  let run: Step[] = [];
  const close = (last: boolean): void => {
    const folded = last && live ? run.slice(0, -KEPT) : run;
    const rest = run.slice(folded.length);
    if (folded.length > 1) {
      out.push({ kind: 'fold', id: folded[0]!.id, steps: folded });
    } else {
      rest.unshift(...folded);
    }
    out.push(...rest.map(step => ({ kind: 'step' as const, step })));
    run = [];
  };
  for (const [i, step] of steps.entries()) {
    if (step.state === 'done') {
      run.push(step);
      continue;
    }
    // what runs now is the end of the turn so far: the steps before it are its last ones
    close(steps.slice(i).every(s => s.state === 'running'));
    out.push({ kind: 'step', step });
  }
  close(true);
  return out;
}

/** A title written as `name(target)`: the name stands out; null — a title in words. */
export function callOf(title: string): { name: string; target: string } | null {
  const m = /^([\w.:/-]{1,80})\((.*)\)$/s.exec(title);
  return m === null ? null : { name: m[1]!, target: m[2]! };
}
