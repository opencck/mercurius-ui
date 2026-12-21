// The daemons of the client app (`daemons.list`, `daemon.act`, `daemon.log`) checked field by field: a row of a wrong
// shape is left out, an unknown action is dropped, texts are cut to the bounds of the server.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj, str } from './guard.js';

export type DaemonState = 'running' | 'waiting' | 'stopped' | 'failed';
export type DaemonAction = 'start' | 'stop' | 'restart' | 'delete';
export type DaemonRow = {
  id: number;
  name: string;
  command: string;
  state: DaemonState;
  autostart: boolean;
  restart: string;
  failures: number;
  ports: number[];
  /** why it stands still, when it does */
  note: string;
  /** names of the secrets in its environment, never their values */
  secrets: string[];
  actions: DaemonAction[];
};

const STATES: readonly string[] = ['running', 'waiting', 'stopped', 'failed'];
const ACTIONS: readonly string[] = ['start', 'stop', 'restart', 'delete'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;
const MAX_ROWS = 64;

const text = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null);

function decodeRow(i: unknown): DaemonRow | null {
  if (!isObj(i)) {
    return null;
  }
  const id = int(i.id, 1);
  const name = str(i.name, 64);
  const state = typeof i.state === 'string' && STATES.includes(i.state) ? (i.state as DaemonState) : null;
  if (id === null || name === null || state === null) {
    return null;
  }
  return {
    id, name, state,
    command: text(i.command, 600) ?? '',
    autostart: i.autostart === true,
    restart: text(i.restart, 20) ?? '',
    failures: int(i.failures, 0) ?? 0,
    ports: Array.isArray(i.ports) ? i.ports.filter((p: unknown): p is number => typeof p === 'number' && Number.isInteger(p) && p > 0 && p < 65536).slice(0, 8) : [],
    note: text(i.note, 400) ?? '',
    secrets: Array.isArray(i.secrets) ? i.secrets.flatMap((s: unknown) => (typeof s === 'string' ? [s.slice(0, 80)] : [])).slice(0, 32) : [],
    actions: Array.isArray(i.actions) ? i.actions.filter((a: unknown): a is DaemonAction => typeof a === 'string' && ACTIONS.includes(a)) : [],
  };
}

export function decodeDaemons(v: unknown): { context: string; items: DaemonRow[] } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return { context: v.context, items: v.items.slice(0, MAX_ROWS).flatMap((i: unknown) => { const r = decodeRow(i); return r === null ? [] : [r]; }) };
}

export function decodeDaemonAct(v: unknown): { ok: boolean; text: string } | null {
  return isObj(v) && typeof v.ok === 'boolean' && typeof v.text === 'string' ? { ok: v.ok, text: v.text.slice(0, 2000) } : null;
}

/** `daemon.log` → the end of the log of a daemon. */
export function decodeDaemonLog(v: unknown): string | null {
  return isObj(v) && typeof v.text === 'string' ? v.text.slice(-20_000) : null;
}
