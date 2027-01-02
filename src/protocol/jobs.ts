// The jobs of the client app (`jobs.contexts`, `jobs.list`, `job.act`) checked field by field: a row of a wrong shape is
// left out, an unknown action is dropped, texts are cut to the bounds of the server.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj, str } from './guard.js';

export type JobContext = { id: string; title: string };
export type JobState = 'active' | 'paused' | 'waiting' | 'done';
export type JobAction = 'pause' | 'resume' | 'run_now' | 'unask' | 'cancel';
export type JobRow = {
  id: number;
  title: string;
  schedule: string;
  state: JobState;
  /** ISO time of the next run in the zone of the job; null — none */
  next: string | null;
  zone: string;
  runs: number;
  result: string | null;
  place: string;
  check: string | null;
  tokens: number | null;
  filter: string | null;
  question: { id: number; text: string; until: string | null } | null;
  actions: JobAction[];
  /** `report` — the output of the check is the result, no model is called */
  mode: 'model' | 'report';
  /** runs on only when the output of its check changed */
  onChange: boolean;
  /** the last 24 hours: runs, those with a model, tokens, and the percent of the agent's (null — not told) */
  day: { runs: number; model: number; tokens: number; share: number | null } | null;
  /** results that wait to be sent, and why */
  held: { count: number; reason: 'quiet' | 'cap' | 'delivery' | null } | null;
};
const HELD: readonly string[] = ['quiet', 'cap', 'delivery'];

function decodeDay(v: unknown): JobRow['day'] {
  const [runs, model, tokens] = isObj(v) ? [int(v.runs, 0), int(v.model, 0), int(v.tokens, 0)] : [null, null, null];
  const share = isObj(v) && typeof v.share === 'number' && Number.isFinite(v.share) && v.share >= 0 ? v.share : null;
  return runs === null || model === null || tokens === null ? null : { runs, model, tokens, share };
}

function decodeHeld(v: unknown): JobRow['held'] {
  const count = isObj(v) ? int(v.count, 1) : null;
  return !isObj(v) || count === null ? null : { count, reason: typeof v.reason === 'string' && HELD.includes(v.reason) ? (v.reason as 'quiet') : null };
}

const STATES: readonly string[] = ['active', 'paused', 'waiting', 'done'];
const ACTIONS: readonly string[] = ['pause', 'resume', 'run_now', 'unask', 'cancel'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;
const MAX_ROWS = 200;

const text = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null);

export function decodeJobContexts(v: unknown): JobContext[] | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  return v.items.slice(0, MAX_ROWS + 2).flatMap((i: unknown) => {
    const id = isObj(i) ? str(i.id, 40) : null;
    const title = isObj(i) ? str(i.title, 200) : null;
    return id !== null && title !== null && CONTEXT.test(id) ? [{ id, title }] : [];
  });
}

function decodeRow(i: unknown): JobRow | null {
  if (!isObj(i)) {
    return null;
  }
  const id = int(i.id, 1);
  const title = str(i.title, 200);
  const state = typeof i.state === 'string' && STATES.includes(i.state) ? (i.state as JobState) : null;
  const runs = int(i.runs, 0);
  if (id === null || title === null || state === null || runs === null) {
    return null;
  }
  const q = i.question;
  const qid = isObj(q) ? int(q.id, 1) : null;
  return {
    id, title, state, runs,
    schedule: text(i.schedule, 200) ?? '',
    next: text(i.next, 40),
    zone: text(i.zone, 64) ?? '',
    result: text(i.result, 600),
    place: text(i.place, 200) ?? '',
    check: text(i.check, 400),
    tokens: typeof i.tokens === 'number' && Number.isInteger(i.tokens) && i.tokens > 0 ? i.tokens : null,
    filter: text(i.filter, 300),
    question: isObj(q) && qid !== null ? { id: qid, text: text(q.text, 400) ?? '', until: text(q.until, 40) } : null,
    actions: Array.isArray(i.actions) ? i.actions.filter((a: unknown): a is JobAction => typeof a === 'string' && ACTIONS.includes(a)) : [],
    mode: i.mode === 'report' ? 'report' : 'model',
    onChange: i.onChange === true,
    day: decodeDay(i.day),
    held: decodeHeld(i.held),
  };
}

export function decodeJobs(v: unknown): { context: string; items: JobRow[] } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return { context: v.context, items: v.items.slice(0, MAX_ROWS).flatMap((i: unknown) => { const r = decodeRow(i); return r === null ? [] : [r]; }) };
}

export function decodeJobAct(v: unknown): { ok: boolean; text: string } | null {
  return isObj(v) && typeof v.ok === 'boolean' && typeof v.text === 'string' ? { ok: v.ok, text: v.text.slice(0, 2000) } : null;
}

/** One run of a job as its log keeps it. */
export type JobRunRow = { number: number; at: string; outcome: string; tokens: number; result: string; actions: string };
const OUTCOMES: readonly string[] = ['done', 'silent', 'skipped', 'unchanged', 'waits', 'approval', 'failed'];

/** `jobs.runs` → the last runs of a job, newest first; a row of a wrong shape is left out. */
export function decodeJobRuns(v: unknown): JobRunRow[] | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  return v.items.slice(0, 50).flatMap((i: unknown) => {
    if (!isObj(i)) {
      return [];
    }
    const number = int(i.number, 1);
    const tokens = int(i.tokens, 0);
    const at = str(i.at, 40);
    const outcome = typeof i.outcome === 'string' && OUTCOMES.includes(i.outcome) ? i.outcome : null;
    return number === null || tokens === null || at === null || outcome === null ? [] : [{ number, at, outcome, tokens, result: text(i.report, 600) ?? text(i.result, 600) ?? '', actions: typeof i.report === 'string' ? text(i.actions, 200) ?? '' : '' }];
  });
}
