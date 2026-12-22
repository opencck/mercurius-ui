// The machines of a context for the client app (`machines.list`) checked field by field: a row of a wrong shape is left
// out, texts are cut to the bounds of the server.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj } from './guard.js';

export type MachineShare = 'screen' | 'audio' | 'net' | 'skills' | 'mcp';
/** what of a machine the member may look at live here */
export type MachineLive = 'screen' | 'mic' | 'system' | 'both';
/** whom the holder let look at their machine, or refused, for good */
export type MachineWatcher = { member: number; name: string; kind: 'screen' | 'audio'; decision: 'always' | 'never' };
/** what the member may do with a machine here, as the server allows it */
export type MachineAction = 'revoke' | 'delete' | 'unbind' | 'rebind';
export type MachineRow = {
  id: number; name: string; os: string; status: 'pending' | 'active' | 'revoked'; online: boolean; holder: string; folder: string;
  shares: MachineShare[]; skills: number; skillsWaiting: number; lastSeen: number | null;
  can: MachineAction[];
  /** the owner of the project took the folder of this machine away from it */
  blocked: boolean;
  live: MachineLive[];
  /** the holder is asked by a card first */
  asks: boolean;
  /** only to the holder */
  watchers: MachineWatcher[];
};

const SHARES: readonly string[] = ['screen', 'audio', 'net', 'skills', 'mcp'];
const ACTIONS: readonly string[] = ['revoke', 'delete', 'unbind', 'rebind'];
const STATUSES: readonly string[] = ['pending', 'active', 'revoked'];
const LIVE: readonly string[] = ['screen', 'mic', 'system', 'both'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

function decodeWatcher(w: unknown): MachineWatcher[] {
  const member = isObj(w) ? int(w.member, 1) : null;
  if (!isObj(w) || member === null || (w.kind !== 'screen' && w.kind !== 'audio') || (w.decision !== 'always' && w.decision !== 'never')) {
    return [];
  }
  return [{ member, name: text(w.name, 100), kind: w.kind, decision: w.decision }];
}

function decodeRow(i: unknown): MachineRow | null {
  const id = isObj(i) ? int(i.id, 1) : null;
  if (!isObj(i) || id === null || typeof i.status !== 'string' || !STATUSES.includes(i.status)) {
    return null;
  }
  return {
    id, name: text(i.name, 64), os: text(i.os, 20), status: i.status as MachineRow['status'], online: i.online === true,
    holder: text(i.holder, 100), folder: text(i.folder, 300),
    shares: Array.isArray(i.shares) ? i.shares.filter((s: unknown): s is MachineShare => typeof s === 'string' && SHARES.includes(s)) : [],
    skills: int(i.skills, 0) ?? 0, skillsWaiting: int(i.skillsWaiting, 0) ?? 0, lastSeen: int(i.lastSeen, 0),
    can: Array.isArray(i.can) ? i.can.filter((s: unknown): s is MachineAction => typeof s === 'string' && ACTIONS.includes(s)) : [], blocked: i.blocked === true,
    live: Array.isArray(i.live) ? i.live.filter((s: unknown): s is MachineLive => typeof s === 'string' && LIVE.includes(s)) : [], asks: i.asks === true,
    watchers: Array.isArray(i.watchers) ? i.watchers.slice(0, 100).flatMap(decodeWatcher) : [],
  };
}

export function decodeMachines(v: unknown): { context: string; items: MachineRow[] } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return { context: v.context, items: v.items.slice(0, 50).flatMap((i: unknown) => { const r = decodeRow(i); return r === null ? [] : [r]; }) };
}

export type MachineDisplay = { n: number; w: number; h: number; primary: boolean };
export function decodeDisplays(v: unknown): { displays: MachineDisplay[] } | null {
  if (!isObj(v) || !Array.isArray(v.displays)) {
    return null;
  }
  return { displays: v.displays.slice(0, 16).flatMap((d: unknown) => {
    const [n, w, h] = isObj(d) ? [int(d.n, 1), int(d.w, 1), int(d.h, 1)] : [null, null, null];
    return !isObj(d) || n === null || w === null || h === null ? [] : [{ n, w, h, primary: d.primary === true }];
  }) };
}

/** A view opened, or a card with the holder. */
export type WatchOpen = { state: 'live'; watch: string } | { state: 'asked' };
export function decodeWatchOpen(v: unknown): WatchOpen | null {
  if (!isObj(v)) {
    return null;
  }
  if (v.state === 'asked') {
    return { state: 'asked' };
  }
  return v.state === 'live' && typeof v.watch === 'string' && /^[0-9a-f]{32}$/.test(v.watch) ? { state: 'live', watch: v.watch } : null;
}

/** The next picture or sound of a view; nothing but `seq` — nothing new yet; `ended` — it is over. */
export type WatchNext =
  | { ended: string }
  | { seq: number; jpeg: string; w: number; h: number; pcm?: undefined }
  | { seq: number; pcm: string; jpeg?: undefined }
  | { seq: number; jpeg?: undefined; pcm?: undefined };
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
export function decodeWatchNext(v: unknown): WatchNext | null {
  if (!isObj(v)) {
    return null;
  }
  if (typeof v.ended === 'string') {
    return { ended: v.ended.slice(0, 300) };
  }
  const seq = int(v.seq, 0);
  if (seq === null) {
    return null;
  }
  const w = int(v.w, 1);
  const h = int(v.h, 1);
  if (typeof v.jpeg === 'string' && w !== null && h !== null && w <= 8192 && h <= 8192 && BASE64.test(v.jpeg)) {
    return { seq, jpeg: v.jpeg, w, h };
  }
  return typeof v.pcm === 'string' && BASE64.test(v.pcm) ? { seq, pcm: v.pcm } : { seq };
}
