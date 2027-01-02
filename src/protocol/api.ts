// The answers of the methods of the client app (AppProtocol::call), checked field by field. A list keeps the items
// that pass and drops the rest; an answer whose own shape is wrong is an error of the call.
// spec: brief/client-app.md#устройство-протокола (main repository)
import { decodeSections, type AgentSection } from './manage.js';
import { steps, type Step, decodeEvent, decodeMessage, MAX_ID, MAX_MESSAGE_TEXT, MAX_NAME, type ChatEvent, type ChatMessage } from './events.js';
import { bool, int, isObj, optStr, str, type Obj } from './guard.js';

export class BadAnswer extends Error {
  constructor(readonly method: string) {
    super(`${method}: an answer of a wrong shape`);
    this.name = 'BadAnswer';
  }
}

const MAX_ITEMS = 2000;
const MAX_TITLE = 1000;

/** `upload` — the largest file a member may send; a server that does not say it takes 20 MB */
export type Limits = { text: number; files: number; page: number; chats: number; upload?: number };
export type Hello = {
  protocol: number;
  epoch: string;
  member: { id: number; name: string };
  messengers: string[];
  limits: Limits;
  rights: { agentOwner: boolean };
  /** what this server offers beyond the base of the protocol (marks, members, project, info); an older one — none */
  features: string[];
  /** how the addresses of runs begin in the messages of this agent; an older server names none */
  runLinks?: string[];
  /** how the addresses of the tabs of the browser of this agent begin */
  tabLinks?: string[];
  /** the sections of the agent this member may manage (`manage` feature); none — an older server or no right */
  manage: AgentSection[];
};

export type ChatKind = 'private' | 'shared' | 'place';
export type ChatItem = {
  id: string;
  kind: ChatKind;
  project: number | null;
  title: string;
  mentionOnly: boolean;
  /** a group or a channel of a messenger whose mode the member may switch */
  canMode?: boolean;
  /** a shared chat in the mirror of its project: what is said here goes to the other places of the project and back */
  mirror?: boolean;
  archived: boolean;
  lastMessageAt: string | null;
  canWrite: boolean;
  /** the messenger of a place (telegram, slack); null — a chat of the client app */
  messenger: string | null;
  /** pinned by this member; false from a server without marks */
  pinned: boolean;
  /** messages not read by this member, 0–99 (99 — 99 and more) */
  unread: number;
  /** its turn waits for a decision on a confirmation card; absent — the server does not tell */
  card?: boolean;
  /** since when the agent works in it, null — it does not; absent — the server does not tell */
  working?: string | null;
  /** renames, archives and deletes it; absent — the server does not tell */
  canManage?: boolean;
  /** may make it shared (a private chat of a project); absent — the server does not tell */
  canShare?: boolean;
};

/** `working` — since when the agent works in the chat, null — it does not; absent — the agent does not say */
/** `prev` — the cursor of the newer page, in the answer of a page asked after a row; null — the page reaches the end */
/** `waiting` — on the newest page: the messages the model has not got yet; `card` — the turn waits for a decision;
 * `tail` — on a page that reaches the end: the steps after the last message, those that run too (absent — an older agent) */
export type HistoryPage = { items: ChatMessage[]; next: number | null; prev?: number | null; working?: string | null; waiting?: string[]; card?: boolean; tail?: Step[] };
/** A message taken back: its words and its files, uploaded again as they were; `lost` — the names of files that are gone. */
export type Withdrawn = {
  message: string; text: string; replyTo: string | null; quote: string | null;
  files: { file: string; name: string; mime: string | null; size: number; kind: string }[]; lost: string[];
};
export type Receipt = { ack: string; duplicate: boolean };
export type Since = { snapshot: true } | { snapshot: false; events: ChatEvent[] };
export type Layout = { layout: Obj; version: number; dropped: string[] };
export type Command = { name: string; args: string; about: string };
export type Device = { id: number; name: string; status: string; os: string; client: string; lastSeenAt: number | null; online: boolean; current: boolean };
export type DeviceInvite = { line: string; code: string; server: string; serverKey: string };
export type Setting = { key: string; group: string; kind: string; about: string; value: string; source: string };
export type Project = { id: number; name: string; goal: string; status: string; access: string };
/** a path of the server for one PUT or GET of a file: the carrier joins it to the server's address */
export type FileTicket = { url: string };
export type Upload = { file: string; url: string };
export type ChatMember = { id: number; name: string; creator: boolean };
export type ProjectMember = { id: number; name: string; level: string };
export type ProjectInfo = Project & { owner: { id: number; name: string } | null; members: ProjectMember[] };
export type FolderItem = { name: string; dir: boolean; size: number; modified: string | null };
export type ProjectFiles = { path: string; items: FolderItem[] };
/** what the header of a chat shows; model, effort and usage (today's spending, as money) only for those allowed to see them */
export type ChatInfo = {
  project: number | null;
  model: string | null;
  effort: string | null;
  usage: string | null;
  /** the tokens of the last request of the conversation and the threshold of its compression; null — not shown */
  context: { used: number; limit: number } | null;
  /** the model and the effort chosen for the chat (null — by the roles, "auto"); null — not this member's to choose */
  choice: { model: string | null; effort: string | null } | null;
  /** where the conversation of a private chat works; null or absent — the chat has no context of its own, or the server tells none */
  conversationContext?: ChatContextItem | null;
  /** what the open conversation has spent, in USD, and how many of its calls have no known price; null — nothing to show; absent — an older agent */
  spend?: { usd: number; unknown: number } | null;
  /**
   * the turn that goes on, for who sees the spend (null — no turn; absent — not told): the tokens it took so far, those
   * the models wrote and its steps (an older agent tells only the first)
   */
  turn?: { tokens: number; written?: number; steps?: number } | null;
};

function decodeTurn(v: unknown): { tokens: number; written?: number; steps?: number } | null {
  const tokens = isObj(v) ? int(v.tokens, 0) : null;
  if (!isObj(v) || tokens === null) {
    return null;
  }
  const written = int(v.written, 0);
  const steps = int(v.steps, 0);
  return { tokens, ...(written === null ? {} : { written }), ...(steps === null ? {} : { steps }) };
}

/** A line of a changed file with its numbers in the old and the new one (the same shape as a line of render/diff.ts). */
export type DiffLineOf = { kind: 'add' | 'remove' | 'context' | 'gap'; text: string; oldNo?: number; newNo?: number };
export type StepFile = { path: string; isNew: boolean; added: number | null; removed: number | null; lines: DiffLineOf[]; more: number };
/** What is behind the line of a step (`chat.step`): the files it changed, the beginning of what a command printed. */
/** `tail` — the last lines of an output, told when the whole was asked for; none of them is in `output` */
export type StepDetail = { files: StepFile[]; command: string | null; exit: number | null; output: string[]; total: number; tail?: string[] };

const LINE_KINDS: ReadonlySet<string> = new Set(['add', 'remove', 'context', 'gap']);

/** The details of a step: lines of files are data of other people, so only text of a bounded length passes. */
export function decodeStepDetail(v: unknown): StepDetail | null {
  if (!isObj(v) || !Array.isArray(v.files) || !Array.isArray(v.output)) {
    return null;
  }
  const files: StepFile[] = [];
  for (const f of v.files.slice(0, 50) as unknown[]) {
    const path = isObj(f) ? str(f.path, 2000) : null;
    if (!isObj(f) || path === null || !Array.isArray(f.lines)) {
      continue;
    }
    const lines: DiffLineOf[] = [];
    for (const l of f.lines.slice(0, 1000) as unknown[]) {
      const text = isObj(l) ? str(l.t, 4000) : null;
      if (isObj(l) && text !== null && typeof l.k === 'string' && LINE_KINDS.has(l.k)) {
        const oldNo = int(l.o, 1);
        const newNo = int(l.n, 1);
        lines.push({ kind: l.k as DiffLineOf['kind'], text, ...(oldNo === null ? {} : { oldNo }), ...(newNo === null ? {} : { newNo }) });
      }
    }
    files.push({ path, isNew: f.new === true, added: int(f.added, 0), removed: int(f.removed, 0), lines, more: int(f.more, 0) ?? 0 });
  }
  return {
    files, command: optStr(v.command, 4000) ?? null, exit: typeof v.exit === 'number' && Number.isInteger(v.exit) ? v.exit : null,
    output: (v.output.slice(0, 100) as unknown[]).flatMap(l => str(l, 4000) ?? []), total: int(v.total, 0) ?? 0,
    ...(Array.isArray(v.tail) ? { tail: (v.tail.slice(0, 400) as unknown[]).flatMap(l => str(l, 4000) ?? []) } : {}),
  };
}

/**
 * The steps of a run read by its number; `chat` — where it went, when the member has that chat in the app; `going` — the
 * run goes on: more steps may come, those that run now stand at the end (an older agent does not say).
 */
export type RunSteps = { chat: string | null; going: boolean; steps: Step[] };

export function decodeRunSteps(v: unknown): RunSteps | null {
  return isObj(v) && Array.isArray(v.steps) ? { chat: optStr(v.chat, 200) ?? null, going: v.going === true, steps: steps(v.steps).steps ?? [] } : null;
}

/** A context a conversation of a private chat can work in: the member's own, the shared one of the owners, a project. */
export type ChatContextItem = { id: string; kind: 'personal' | 'global' | 'project'; project: number | null; title: string };
/** The contexts the member may take in a chat (`chat.contexts`) and the one it works in now. */
export type ChatContexts = { items: ChatContextItem[]; current: string };

/**
 * What the model and the effort of a chat can be (`chat.models`): the models of the lists with their roles, the levels
 * of effort (none — the server does not offer the effort), and the choices now.
 */
/** A category of models other than text: its list and the model chosen for the chat (null — by the list). */
export type ChatModelCategory = { category: string; items: string[]; choice: string | null };
export type ChatModels = { items: { model: string; roles: string[] }[]; choice: string | null; efforts: string[]; effort: string | null; categories: ChatModelCategory[] };
/** the category of the text model, the one that leads the conversation */
export const TEXT_CATEGORY = 'text';

const TICKET_PATH = /^\/api\/app\/files\/[A-Za-z0-9_-]{16,128}$/;

function items<T>(v: unknown, decode: (item: unknown) => T | null): T[] | null {
  const list = isObj(v) ? v.items : null;
  if (!Array.isArray(list)) {
    return null;
  }
  const out: T[] = [];
  for (const item of list.slice(0, MAX_ITEMS)) {
    const decoded = decode(item);
    if (decoded !== null) {
      out.push(decoded);
    }
  }
  return out;
}

const strings = (v: unknown, max: number, count: number): string[] | null =>
  Array.isArray(v) && v.length <= count && v.every(s => typeof s === 'string' && s.length <= max) ? (v as string[]) : null;

export function decodeHello(v: unknown): Hello | null {
  if (!isObj(v) || !isObj(v.member) || !isObj(v.limits) || !isObj(v.rights)) {
    return null;
  }
  const protocol = int(v.protocol, 1);
  const epoch = str(v.epoch, 128);
  const memberId = int(v.member.id, 1);
  const name = optStr(v.member.name, MAX_NAME);
  const messengers = strings(v.messengers, 32, 32);
  const l = v.limits;
  const upload = int(l.upload, 1);
  const limits = { text: int(l.text, 1), files: int(l.files, 0), page: int(l.page, 1), chats: int(l.chats, 0), ...(upload === null ? {} : { upload }) };
  const agentOwner = bool(v.rights.agentOwner);
  const features = v.features === undefined ? [] : strings(v.features, 32, 64);
  if (protocol === null || epoch === null || memberId === null || name === undefined || messengers === null || agentOwner === null || features === null
    || limits.text === null || limits.files === null || limits.page === null || limits.chats === null) {
    return null;
  }
  return { protocol, epoch, member: { id: memberId, name: name ?? '' }, messengers, limits: limits as Limits, rights: { agentOwner }, features, runLinks: strings(v.runLinks, 512, 8) ?? [], tabLinks: strings(v.tabLinks, 512, 8) ?? [], manage: decodeSections(v.manage) };
}

export function decodeChat(v: unknown): ChatItem | null {
  if (!isObj(v)) {
    return null;
  }
  const chatId = str(v.id, 160);
  const kind = v.kind === 'private' || v.kind === 'shared' || v.kind === 'place' ? v.kind : null;
  const project = v.project === null || v.project === undefined ? null : int(v.project, 1);
  const title = str(v.title, MAX_TITLE);
  const mentionOnly = v.mentionOnly === undefined ? false : bool(v.mentionOnly);
  const archived = bool(v.archived);
  const lastMessageAt = optStr(v.lastMessageAt, 40);
  const canWrite = bool(v.canWrite);
  const messenger = optStr(v.messenger, 32);
  const pinned = v.pinned === undefined ? false : bool(v.pinned);
  const unread = v.unread === undefined ? 0 : int(v.unread, 0);
  if (chatId === null || chatId === '' || kind === null || (v.project !== null && v.project !== undefined && project === null) || title === null
    || mentionOnly === null || archived === null || lastMessageAt === undefined || canWrite === null || messenger === undefined
    || pinned === null || unread === null) {
    return null;
  }
  return {
    id: chatId, kind, project, title, mentionOnly, archived, lastMessageAt, canWrite, messenger, pinned, unread: Math.min(unread, 99),
    ...(typeof v.card === 'boolean' ? { card: v.card } : {}), ...(v.working === undefined ? {} : { working: optStr(v.working, 40) ?? null }),
    ...(typeof v.canManage === 'boolean' ? { canManage: v.canManage } : {}), ...(typeof v.canShare === 'boolean' ? { canShare: v.canShare } : {}),
    ...(typeof v.mirror === 'boolean' ? { mirror: v.mirror } : {}), ...(typeof v.canMode === 'boolean' ? { canMode: v.canMode } : {}),
  };
}

export function decodeChats(v: unknown): ChatItem[] | null {
  return items(v, decodeChat);
}

export function decodePage(v: unknown, agentName = ''): HistoryPage | null {
  const list = items(v, item => (isObj(item) ? decodeMessage(item, agentName) : null));
  if (list === null || !isObj(v)) {
    return null;
  }
  const next = v.next === null || v.next === undefined ? null : int(v.next, 1);
  const working = v.working === undefined ? undefined : optStr(v.working, 40);
  const prev = v.prev === null || v.prev === undefined ? null : int(v.prev, 1);
  const waiting = v.waiting === undefined ? null : strings(v.waiting, MAX_ID, 1000);
  if ((v.next !== null && v.next !== undefined && next === null) || (v.prev !== null && v.prev !== undefined && prev === null)) {
    return null;
  }
  return { items: list, next, ...(v.prev === undefined ? {} : { prev }), ...(working === undefined ? {} : { working }), ...(waiting === null ? {} : { waiting }), ...(typeof v.card === 'boolean' ? { card: v.card } : {}), ...(Array.isArray(v.tail) ? { tail: steps(v.tail).steps ?? [] } : {}) };
}

/** The answer to `chat.withdraw`. */
export function decodeWithdrawn(v: unknown): Withdrawn[] | null {
  if (!isObj(v) || !Array.isArray(v.withdrawn) || v.withdrawn.length > 50) {
    return null;
  }
  const out: Withdrawn[] = [];
  for (const w of v.withdrawn as unknown[]) {
    if (!isObj(w) || !Array.isArray(w.files) || w.files.length > 100) {
      return null;
    }
    const message = str(w.message, MAX_ID);
    const text = str(w.text, MAX_MESSAGE_TEXT);
    const replyTo = optStr(w.replyTo, MAX_ID);
    const quote = optStr(w.quote, MAX_MESSAGE_TEXT);
    const lost = strings(w.lost, MAX_NAME, 100);
    const files: Withdrawn['files'] = [];
    for (const f of w.files as unknown[]) {
      const file = isObj(f) ? str(f.file, MAX_ID) : null;
      const name = isObj(f) ? str(f.name, MAX_NAME) : null;
      const mime = isObj(f) ? optStr(f.mime, 200) : undefined;
      if (!isObj(f) || file === null || file === '' || name === null || mime === undefined) {
        return null;
      }
      files.push({ file, name, mime, size: int(f.size, 0) ?? 0, kind: str(f.kind, 32) ?? 'document' });
    }
    if (message === null || text === null || replyTo === undefined || quote === undefined || lost === null) {
      return null;
    }
    out.push({ message, text, replyTo, quote, files, lost });
  }
  return out;
}

export function decodeReceipt(v: unknown): Receipt | null {
  if (!isObj(v)) {
    return null;
  }
  const ack = str(v.ack, MAX_ID);
  const duplicate = bool(v.duplicate);
  return ack === null || ack === '' || duplicate === null ? null : { ack, duplicate };
}

/** The answer of `chat.since`; an event of another chat or a malformed one in it asks for a snapshot instead. */
export function decodeSince(v: unknown, chat: string): Since | null {
  if (!isObj(v)) {
    return null;
  }
  if (v.snapshot === true) {
    return { snapshot: true };
  }
  if (!Array.isArray(v.events)) {
    return null;
  }
  const events: ChatEvent[] = [];
  for (const raw of v.events) {
    const event = decodeEvent(raw);
    if (event === null || event.chat !== chat || event.seq === null) {
      // a hole in the replay cannot be shown as the gap: the page of the history is the truth then
      if (isObj(raw) && typeof raw.type === 'string' && !KNOWN.has(raw.type) && raw.chat === chat && int(raw.seq, 1) !== null) {
        continue; // an event of a type this client does not show (a location, a poll) leaves no hole in what it shows
      }
      return { snapshot: true };
    }
    events.push(event);
  }
  return { snapshot: false, events };
}

const KNOWN: ReadonlySet<string> = new Set(['message', 'edit', 'delete', 'file', 'stream.start', 'stream.delta', 'stream.step', 'stream.stop', 'status', 'usage', 'note']);

export function decodeLayout(v: unknown): Layout | null {
  if (!isObj(v) || !isObj(v.layout)) {
    return null;
  }
  const version = int(v.version, 0);
  const dropped = v.dropped === undefined ? [] : strings(v.dropped, 160, 64);
  return version === null || dropped === null ? null : { layout: v.layout, version, dropped };
}

export function decodeVersion(v: unknown): number | null {
  return isObj(v) ? int(v.version, 0) : null;
}

/** The open nodes of the list of chats of the member and their version (0 — never kept). */
export type SidebarNodes = { nodes: Record<string, boolean>; version: number };

const NODE_KEY = /^(none|project:[1-9]\d{0,9}|archive:(none|[1-9]\d{0,9}))$/;

/** The answer to `sidebar.get`: only known nodes with a boolean, at most 500. */
export function decodeSidebarNodes(v: unknown): SidebarNodes | null {
  const version = isObj(v) ? int(v.version, 0) : null;
  if (!isObj(v) || version === null || !isObj(v.nodes)) {
    return null;
  }
  const nodes: Record<string, boolean> = {};
  for (const [key, open] of Object.entries(v.nodes).slice(0, 500)) {
    if (NODE_KEY.test(key) && typeof open === 'boolean') {
      nodes[key] = open;
    }
  }
  return { nodes, version };
}

export type Deletion = { deleted: string[]; refused: { chat: string; reason: string }[] };

/** The answer to `chats.delete {chats}`: what went and what was refused with the reason. */
export function decodeDeletion(v: unknown): Deletion | null {
  if (!isObj(v) || !Array.isArray(v.refused)) {
    return null;
  }
  const deleted = strings(v.deleted, 80, 50);
  const refused: Deletion['refused'] = [];
  for (const r of v.refused.slice(0, 50)) {
    if (!isObj(r) || typeof r.chat !== 'string' || typeof r.reason !== 'string') {
      return null;
    }
    refused.push({ chat: r.chat.slice(0, 80), reason: r.reason.slice(0, 40) });
  }
  return deleted === null ? null : { deleted, refused };
}

export function decodeOk(v: unknown): boolean {
  return isObj(v) && v.ok === true;
}

export function decodeStopped(v: unknown): boolean | null {
  return isObj(v) ? bool(v.stopped) : null;
}

export function decodeCommands(v: unknown): Command[] | null {
  return items(v, c => {
    if (!isObj(c)) {
      return null;
    }
    const name = str(c.name, 64);
    const args = c.args === undefined ? '' : str(c.args, 200);
    const about = c.about === undefined ? '' : str(c.about, 2000);
    return name === null || !name.startsWith('/') || args === null || about === null ? null : { name, args, about };
  });
}

export function decodeDevices(v: unknown): Device[] | null {
  return items(v, d => {
    if (!isObj(d)) {
      return null;
    }
    const deviceId = int(d.id, 1);
    const name = str(d.name, 255);
    const status = str(d.status, 32);
    const os = d.os === undefined || d.os === null ? '' : str(d.os, 64);
    const client = d.client === undefined || d.client === null ? '' : str(d.client, 128);
    const lastSeenAt = d.lastSeenAt === null || d.lastSeenAt === undefined ? null : int(d.lastSeenAt, 0);
    const online = bool(d.online);
    const current = bool(d.current);
    return deviceId === null || name === null || status === null || os === null || client === null || online === null || current === null
      || (d.lastSeenAt !== null && d.lastSeenAt !== undefined && lastSeenAt === null)
      ? null
      : { id: deviceId, name, status, os, client, lastSeenAt, online, current };
  });
}

export function decodeDeviceInvite(v: unknown): DeviceInvite | null {
  if (!isObj(v)) {
    return null;
  }
  const line = str(v.line, 2000);
  const code = str(v.code, 64);
  const server = str(v.server, 1000);
  const serverKey = str(v.serverKey, 80);
  return line === null || code === null || server === null || serverKey === null ? null : { line, code, server, serverKey };
}

export function decodeSettings(v: unknown): Setting[] | null {
  return items(v, s => {
    if (!isObj(s)) {
      return null;
    }
    const fields = ['key', 'group', 'kind', 'about', 'value', 'source'] as const;
    const out: Partial<Setting> = {};
    for (const f of fields) {
      const value = str(s[f], f === 'about' || f === 'value' ? 4000 : 128);
      if (value === null) {
        return null;
      }
      out[f] = value;
    }
    return out as Setting;
  });
}

export function decodeProjects(v: unknown): Project[] | null {
  return items(v, p => {
    if (!isObj(p)) {
      return null;
    }
    const projectId = int(p.id, 1);
    const name = str(p.name, MAX_TITLE);
    const goal = p.goal === undefined || p.goal === null ? '' : str(p.goal, 4000);
    const status = str(p.status, 50);
    const access = str(p.access, 20);
    return projectId === null || name === null || goal === null || status === null || access === null ? null : { id: projectId, name, goal, status, access };
  });
}

/** What came of creating or deleting a project: `text` — the words of the server, `project` — the one created. */
export type ProjectMade = { ok: boolean; text: string; project?: Project };

export function decodeProjectMade(v: unknown): ProjectMade | null {
  if (!isObj(v) || typeof v.ok !== 'boolean' || typeof v.text !== 'string') {
    return null;
  }
  const [project] = v.project === undefined ? [] : decodeProjects({ items: [v.project] }) ?? [];
  return { ok: v.ok, text: v.text.slice(0, 2000), ...(project === undefined ? {} : { project }) };
}

/** A one-time code to connect this computer as a machine of the member (`machines.code`). */
export type MachineCode = { code: string; server: string; serverKey: string; expires: number };

export function decodeMachineCode(v: unknown): MachineCode | null {
  if (typeof v !== 'object' || v === null) {
    return null;
  }
  const { code, server, serverKey, expires } = v as Record<string, unknown>;
  return typeof code === 'string' && code !== '' && code.length <= 256 && typeof server === 'string' && /^https?:\/\//.test(server) && server.length <= 512
    && typeof serverKey === 'string' && /^SHA256:[0-9a-f]{64}$/.test(serverKey) && typeof expires === 'number' && Number.isInteger(expires) && expires > 0
    ? { code, server, serverKey, expires }
    : null;
}

export function decodeTicket(v: unknown): FileTicket | null {
  const url = isObj(v) ? str(v.url, 200) : null;
  return url !== null && TICKET_PATH.test(url) ? { url } : null;
}

export function decodeUpload(v: unknown): Upload | null {
  const ticket = decodeTicket(v);
  const file = isObj(v) ? str(v.file, MAX_ID) : null;
  return ticket === null || file === null || file === '' ? null : { file, url: ticket.url };
}

export function decodeChatMembers(v: unknown): ChatMember[] | null {
  return items(v, m => {
    if (!isObj(m)) {
      return null;
    }
    const memberId = int(m.id, 1);
    const name = str(m.name, MAX_NAME);
    const creator = m.creator === undefined ? false : bool(m.creator);
    return memberId === null || name === null || creator === null ? null : { id: memberId, name, creator };
  });
}

export function decodeProjectInfo(v: unknown): ProjectInfo | null {
  const [base] = decodeProjects({ items: [v] }) ?? [];
  if (base === undefined || !isObj(v)) {
    return null;
  }
  let owner: ProjectInfo['owner'] = null;
  if (isObj(v.owner)) {
    const ownerId = int(v.owner.id, 1);
    const ownerName = str(v.owner.name, MAX_NAME);
    owner = ownerId === null || ownerName === null ? null : { id: ownerId, name: ownerName };
  }
  const members = v.members === undefined ? [] : items({ items: v.members }, m => {
    if (!isObj(m)) {
      return null;
    }
    const memberId = int(m.id, 1);
    const name = str(m.name, MAX_NAME);
    const level = str(m.level, 20);
    return memberId === null || name === null || level === null ? null : { id: memberId, name, level };
  });
  return members === null ? null : { ...base, owner, members };
}

export function decodeProjectFiles(v: unknown): ProjectFiles | null {
  if (!isObj(v)) {
    return null;
  }
  const path = v.path === undefined ? '' : str(v.path, 4096);
  const list = items(v, f => {
    if (!isObj(f)) {
      return null;
    }
    const name = str(f.name, 255);
    const dir = bool(f.dir);
    const size = f.size === undefined || f.size === null ? 0 : int(f.size, 0);
    const modified = optStr(f.modified, 40);
    // a name is one part of a path: never a separator, never a step up
    return name === null || name === '' || name === '.' || name === '..' || [...'/\0'].some(c => name.includes(c)) || dir === null || size === null || modified === undefined
      ? null : { name, dir, size, modified };
  });
  return path === null || list === null ? null : { path, items: list };
}

/** What the settings.json files of the levels say for a chat, already one over another; a key none of them sets is absent. */
export type ChatSettings = {
  spinnerVerbs?: { mode: 'append' | 'replace'; verbs: string[] };
  prefersReducedMotion?: boolean;
  promptSuggestionEnabled?: boolean;
};

/** A key of a wrong shape is left out: a mistake in one is no reason to lose the others. */
export function decodeChatSettings(v: unknown): ChatSettings | null {
  if (!isObj(v) || !isObj(v.settings)) {
    return null;
  }
  const s = v.settings;
  const verbs = isObj(s.spinnerVerbs) && Array.isArray(s.spinnerVerbs.verbs) ? s.spinnerVerbs.verbs.slice(0, 500).filter((w): w is string => typeof w === 'string' && w !== '' && w.length <= 80) : [];
  const still = bool(s.prefersReducedMotion);
  const suggest = bool(s.promptSuggestionEnabled);
  return {
    ...(verbs.length === 0 ? {} : { spinnerVerbs: { mode: isObj(s.spinnerVerbs) && s.spinnerVerbs.mode === 'replace' ? 'replace' as const : 'append' as const, verbs } }),
    ...(still === null ? {} : { prefersReducedMotion: still }),
    ...(suggest === null ? {} : { promptSuggestionEnabled: suggest }),
  };
}

/** The likely next message: one line of plain text; '' — there is none. */
export function decodeSuggestion(v: unknown): { text: string } | null {
  if (!isObj(v)) {
    return null;
  }
  const text = optStr(v.text, 400);
  return text === undefined || /\p{C}/u.test(text ?? '') ? null : { text: text ?? '' };
}

/** Names of models, each a model reference: another is left out. */
export function decodeSuggestModels(v: unknown): string[] | null {
  return isObj(v) && Array.isArray(v.models) ? v.models.filter((m): m is string => typeof m === 'string' && /^[A-Za-z0-9._:/@-]{1,200}$/.test(m)).slice(0, 200) : null;
}

/** A wrong spend is no spend: the rest of the header is not thrown away for it. */
function decodeSpend(v: unknown): { usd: number; unknown: number } | null {
  const unknown = isObj(v) ? int(v.unknown, 0) : null;
  return isObj(v) && typeof v.usd === 'number' && Number.isFinite(v.usd) && v.usd >= 0 && unknown !== null ? { usd: v.usd, unknown } : null;
}

export function decodeChatInfo(v: unknown): ChatInfo | null {
  if (!isObj(v)) {
    return null;
  }
  const project = v.project === null || v.project === undefined ? null : int(v.project, 1);
  // an unset model may come as '': nothing to show
  const model = v.model === '' ? null : optStr(v.model, 200);
  const effort = optStr(v.effort, 40);
  // the spending of the agent since midnight UTC, in USD: shown as money, two places
  const day = isObj(v.usage) && typeof v.usage.day === 'number' && Number.isFinite(v.usage.day) && v.usage.day >= 0 ? v.usage.day : null;
  const usage = v.usage === null || v.usage === undefined ? null : day === null ? undefined : '$' + day.toFixed(2);
  let context: ChatInfo['context'] = null;
  if (isObj(v.context)) {
    const used = int(v.context.used, 0);
    const limit = int(v.context.limit, 1);
    context = used === null || limit === null ? null : { used, limit };
  }
  if ((v.project !== null && v.project !== undefined && project === null) || model === undefined || effort === undefined || usage === undefined) {
    return null;
  }
  // an older server tells no choice; one that is not a name is not shown
  const chosen = isObj(v.choice) ? optStr(v.choice.model, 200) : undefined;
  // a server without the effort of a chat tells none: "auto"
  const chosenEffort = isObj(v.choice) ? optStr(v.choice.effort, 20) ?? '' : '';
  return {
    project, model, effort, usage, context,
    choice: chosen === undefined ? null : { model: chosen === '' ? null : chosen, effort: chosenEffort === '' ? null : chosenEffort },
    // an older server tells no context of the conversation: the field is not there
    ...('spend' in v ? { spend: decodeSpend(v.spend) } : {}),
    ...('turn' in v ? { turn: decodeTurn(v.turn) } : {}),
    ...('conversationContext' in v ? { conversationContext: contextItem(v.conversationContext) } : {}),
  };
}

function contextItem(v: unknown): ChatContextItem | null {
  if (!isObj(v)) {
    return null;
  }
  const id = str(v.id, 40);
  const title = str(v.title, 200);
  const kind = v.kind === 'personal' || v.kind === 'global' || v.kind === 'project' ? v.kind : null;
  const project = v.project === null || v.project === undefined ? null : int(v.project, 1);
  if (id === null || id === '' || title === null || kind === null || ((kind === 'project') !== (project !== null))) {
    return null;
  }
  return { id, kind, project, title };
}

/** spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository) */
export function decodeChatContexts(v: unknown): ChatContexts | null {
  const current = isObj(v) ? str(v.current, 40) : null;
  if (!isObj(v) || !Array.isArray(v.items) || current === null || current === '') {
    return null;
  }
  return { items: v.items.slice(0, 200).map(contextItem).filter((i): i is ChatContextItem => i !== null), current };
}

/** The answer of `chat.context`: the context now. */
export function decodeChatContext(v: unknown): { context: string } | null {
  const context = isObj(v) ? str(v.context, 40) : null;
  return context === null || context === '' ? null : { context };
}

/** spec: brief/models.md#модель-чата (main repository) */
export function decodeChatModels(v: unknown): ChatModels | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  const choice = optStr(v.choice, 200);
  if (choice === undefined) {
    return null;
  }
  const out: ChatModels['items'] = [];
  for (const item of v.items.slice(0, 200)) {
    const model = isObj(item) ? str(item.model, 200) : null;
    if (!isObj(item) || model === null || model === '') {
      continue;
    }
    const roles = Array.isArray(item.roles) ? item.roles.filter((r): r is string => typeof r === 'string' && r !== '' && r.length <= 40).slice(0, 8) : [];
    out.push({ model, roles });
  }
  const efforts = Array.isArray(v.efforts) ? v.efforts.filter((e): e is string => typeof e === 'string' && e !== '' && e.length <= 20).slice(0, 12) : [];
  const effort = optStr(v.effort, 20) ?? '';
  // spec: brief/models.md#модель-чата-по-категориям (main repository) — an older server tells no categories
  const categories: ChatModelCategory[] = [];
  for (const c of Array.isArray(v.categories) ? v.categories.slice(0, 12) : []) {
    const category = isObj(c) ? str(c.category, 20) : null;
    const chosen = isObj(c) ? optStr(c.choice, 200) : undefined;
    if (!isObj(c) || category === null || !/^[a-z]+$/.test(category) || category === TEXT_CATEGORY || chosen === undefined || !Array.isArray(c.items)) {
      continue;
    }
    const models = c.items.filter((m): m is string => typeof m === 'string' && m !== '' && m.length <= 200).slice(0, 40);
    if (models.length > 0) {
      categories.push({ category, items: models, choice: chosen === '' ? null : chosen });
    }
  }
  return { items: out, choice: choice === '' ? null : choice, efforts, effort: effort === '' ? null : effort, categories };
}

/** The answer of `chat.effort`: the choice now. */
export function decodeChatEffort(v: unknown): { effort: string | null } | null {
  if (!isObj(v) || !('effort' in v)) {
    return null;
  }
  const effort = optStr(v.effort, 20);
  return effort === undefined ? null : { effort: effort === '' ? null : effort };
}

/** The answer of `chat.model`: the choice now. */
export function decodeChatModel(v: unknown): { model: string | null } | null {
  if (!isObj(v) || !('model' in v)) {
    return null;
  }
  const model = optStr(v.model, 200);
  return model === undefined ? null : { model: model === '' ? null : model };
}
