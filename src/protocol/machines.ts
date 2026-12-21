// The machines of a context for the client app (`machines.list`) checked field by field: a row of a wrong shape is left
// out, texts are cut to the bounds of the server.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { int, isObj } from './guard.js';

export type MachineShare = 'screen' | 'audio' | 'net' | 'skills';
export type MachineRow = {
  id: number; name: string; os: string; status: 'pending' | 'active'; online: boolean; holder: string; folder: string;
  shares: MachineShare[]; skills: number; skillsWaiting: number; lastSeen: number | null;
};

const SHARES: readonly string[] = ['screen', 'audio', 'net', 'skills'];
const STATUSES: readonly string[] = ['pending', 'active'];
const CONTEXT = /^(member:\d{1,10}|global|project:\d{1,10})$/;

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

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
  };
}

export function decodeMachines(v: unknown): { context: string; items: MachineRow[] } | null {
  if (!isObj(v) || typeof v.context !== 'string' || !CONTEXT.test(v.context) || !Array.isArray(v.items)) {
    return null;
  }
  return { context: v.context, items: v.items.slice(0, 50).flatMap((i: unknown) => { const r = decodeRow(i); return r === null ? [] : [r]; }) };
}
