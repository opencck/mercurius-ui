// The subagents of the client app (`subagents.list`, `subagent.act`) checked field by field: a row of a wrong shape is
// left out, an unknown action is dropped, texts are cut to the bounds of the server.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj } from './guard.js';

export type SubagentAction = 'stop' | 'stop_part' | 'steer';
export type SubagentPart = { position: number; goal: string; state: string; summary: string; tokens: number; actions: SubagentAction[]; /** the run it is opened by; null — not begun, or an older agent */ run: number | null };
/** `turn` — the turn that gave the work waits for it: it has no number and stops with the turn */
export type SubagentRow = { key: string; turn: boolean; id: number; status: 'running' | 'done' | 'stopped'; stopping: boolean; secondsLeft: number; report: string; parts: SubagentPart[]; actions: SubagentAction[] };

const ACTIONS: readonly string[] = ['stop', 'stop_part', 'steer'];
const STATUSES: readonly string[] = ['running', 'done', 'stopped'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const actions = (v: unknown): SubagentAction[] => (Array.isArray(v) ? v.filter((a: unknown): a is SubagentAction => typeof a === 'string' && ACTIONS.includes(a)) : []);

function decodePart(i: unknown): SubagentPart | null {
  const position = isObj(i) ? int(i.position, 0) : null;
  if (!isObj(i) || position === null) {
    return null;
  }
  return { position, goal: text(i.goal, 300), state: text(i.state, 20), summary: text(i.summary, 600), tokens: int(i.tokens, 0) ?? 0, actions: actions(i.actions), run: int(i.run, 1) };
}

function decodeRow(i: unknown): SubagentRow | null {
  const id = isObj(i) ? int(i.id, 0) : null;
  const key = isObj(i) ? text(i.key, 40) : '';
  if (!isObj(i) || id === null || (id === 0 && key === '') || typeof i.status !== 'string' || !STATUSES.includes(i.status)) {
    return null;
  }
  return {
    key: id === 0 ? key : String(id), turn: id === 0, id, status: i.status as SubagentRow['status'], stopping: i.stopping === true, secondsLeft: int(i.secondsLeft, 0) ?? 0, report: text(i.report, 600),
    parts: Array.isArray(i.parts) ? i.parts.slice(0, 16).flatMap((p: unknown) => { const d = decodePart(p); return d === null ? [] : [d]; }) : [],
    actions: actions(i.actions),
  };
}

export function decodeSubagents(v: unknown): { context: string; items: SubagentRow[] } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return { context: v.context, items: v.items.slice(0, 30).flatMap((i: unknown) => { const r = decodeRow(i); return r === null ? [] : [r]; }) };
}

export function decodeSubagentAct(v: unknown): { ok: boolean; text: string } | null {
  return isObj(v) && typeof v.ok === 'boolean' && typeof v.text === 'string' ? { ok: v.ok, text: v.text.slice(0, 2000) } : null;
}
