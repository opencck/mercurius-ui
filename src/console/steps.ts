// Which steps of a turn the console shows as lines and which as one line for several. What needs attention is always a
// line: a step that runs, one that failed. Steps that ended well and stand side by side go into one line; while the
// turn goes on the last two of them stay lines, so the feed does not jump under the eyes.
// spec: brief/client-app.md#шаги-в-консоли (main repository)
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { WorkPart } from '../protocol/index.js';
import { isThought, type Step } from '../state/index.js';
import './words.js';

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
    // the server says what may fold; one that tells the title alone — by how the step ended
    if (step.state === 'done' && !isThought(step) && (step.info?.fold ?? true)) {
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

/** A thought of the agent and the actions it led to; the actions before any thought are a part without one. */
export type StepPart = { id: string; thought: Step | null; actions: Step[] };

// spec: brief/client-app.md#мысли-агента (main repository)
export function partsOfSteps(steps: Step[]): StepPart[] {
  const out: StepPart[] = [];
  for (const step of steps) {
    if (isThought(step)) {
      out.push({ id: step.id, thought: step, actions: [] });
    } else if (out.length === 0) {
      out.push({ id: step.id, thought: null, actions: [step] });
    } else {
      out.at(-1)!.actions.push(step);
    }
  }
  return out;
}

const WORDS: Readonly<Record<string, string>> = { read: 'console.did.read', search: 'console.did.search', command: 'console.did.command', edit: 'console.did.edit', send: 'console.did.send', delegate: 'console.did.delegate' };

/** What the steps of one line did, counted: `read 3 · searched 2 · ssh 5`. */
export function summaryOf(steps: Step[]): string {
  const counts = new Map<string, number>();
  for (const s of steps) {
    const group = s.info?.group ?? '';
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  if (counts.has('')) {
    return fill('console.steps', { n: steps.length });
  }
  const text = [...counts].map(([group, n]) => {
    const name = /^(?:mcp|tool):(.+)$/.exec(group)?.[1];
    return name === undefined ? fill(WORDS[group] ?? 'console.did.other', { n }) : fill('console.did.named', { name, n });
  }).join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A part of a delegation that can be opened. */
export type OpenPart = { run: number; goal: string };

/** How a part goes, in words; a state of a newer agent as it is. */
export const partState = (p: WorkPart): string => (/^(waiting|running|done|limit|stopped|failed)$/.test(p.state) ? t('part.' + p.state) : p.state);

/** The parts that run now and can be opened. */
export const partsGoing = (steps: Step[]): OpenPart[] => steps.flatMap(s => (s.info?.parts ?? []).flatMap(p => (p.state === 'running' && p.run !== null ? [{ run: p.run, goal: p.goal }] : [])));

/** The name and the target of a step: as the server tells them, else read out of the title; null — a title in words. */
export const namedOf = (s: Step): { name: string; target: string } | null => (s.info !== undefined ? { name: s.info.tool, target: s.info.target } : callOf(s.title));

/** How a step ended, in a few words: the counts, why it failed, that somebody allowed it. */
export const outcomeOf = (s: Step): string => [s.info?.note, s.state === 'failed' ? s.info?.reason : '', s.info?.approved === true ? t('console.allowed') : ''].filter(Boolean).join(' · ');

/** How long a turn goes on: `42s`, `3m 05s`. */
export function spentOf(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${String(s)}s` : `${String(Math.floor(s / 60))}m ${String(s % 60).padStart(2, '0')}s`;
}

/** A count short enough for a line: `950`, `21.4k`, `1.2M`. */
export function shortCount(n: number): string {
  const short = (v: number, unit: string): string => (v < 100 ? String(Math.floor(v * 10) / 10) : String(Math.floor(v))) + unit;
  return n < 1000 ? String(n) : n < 1_000_000 ? short(n / 1000, 'k') : short(n / 1_000_000, 'M');
}

/** Money of a conversation for the status line: nothing at zero, `<$0.01` below a cent. */
export function spendText(usd: number): string {
  return usd <= 0 ? '' : usd < 0.01 ? '<$0.01' : '$' + usd.toFixed(2);
}

/** A title written as `name(target)`: the name stands out; null — a title in words. */
export function callOf(title: string): { name: string; target: string } | null {
  const m = /^([\w.:/-]{1,80})\((.*)\)$/s.exec(title);
  return m === null ? null : { name: m[1]!, target: m[2]! };
}
