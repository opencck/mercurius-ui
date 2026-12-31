// The events of a chat (`chat.event {chat, seq, type, payload}`) and the other notifications of the server, checked
// field by field: a wrong type, a missing field or an oversize value drops the event, an unknown type is dropped too.
// The shapes are those of the messenger ws (WebsocketMessenger), the members' messages it publishes, the places of
// other messengers (AppPlaces) and the history (AppHistory); all three kinds of message become one ChatMessage.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#досылка-и-квитанции (main repository) — ack, answer and typing carry no number
import { bool, int, isObj, optStr, str, type Obj } from './guard.js';

/** bounds of what the client keeps; the server's are smaller (a message is 65 536 letters, a name 255) */
export const MAX_MESSAGE_TEXT = 140_000;
export const MAX_NAME = 512;
export const MAX_ID = 128;
/** a delta the server joined: up to 256 KiB of parts, then one more part */
export const MAX_DELTA_TEXT = 300_000;
const MAX_CHAT = 160;
const MAX_TIME = 40;
const MAX_ROWS = 20;
const MAX_IN_ROW = 20;
const MAX_BUTTON = 512;
const MAX_FILES = 10;
/** a file event carries at most 256 KiB inline: base64 of it, with room for padding */
const MAX_INLINE = 360_000;
/** the words of one voice message the client shows */
const MAX_TRANSCRIPT = 20_000;
/** the longest quote of a reply, in characters, with room for UTF-16: 1024 code points on the server */
const MAX_QUOTE = 2048;
const MAX_USAGE_KEYS = 32;

export type Button = { text: string; data: string };
/**
 * A file of a message. `kind` — what the messenger calls it (voice, audio, photo, video, document); `duration` — of a
 * voice or audio in seconds; `transcript` — the words of a voice the agent recognized (null — not yet or none).
 * spec: brief/client-app.md#голос-в-клиентском-приложении (main repository)
 */
export type FileRef = { name: string; mime: string | null; size: number; file: string | null; kind?: string; duration?: number | null; transcript?: string | null };
export type Author = 'bot' | 'person';

/** A message of a chat as the client shows it, from a live event, a replay or a page of the history. */
export type ChatMessage = {
  id: string;
  author: Author;
  member: number | null;
  name: string;
  text: string;
  replyTo: string | null;
  buttons: Button[][];
  files: FileRef[];
  /** ISO time; null — a live event, which carries no time */
  at: string | null;
  editedAt: string | null;
  /** the piece of the replied message the author selected; absent — the reply is to the whole message */
  quote?: string;
  /** the steps that led to this answer, from a page of the history */
  steps?: Step[];
  /** the number the cursors of a page are made of; absent in a live message of a chat of the app */
  row?: number;
};

export type StepState = 'running' | 'done' | 'failed';
/**
 * What a step is, told by the server beside its title: the tool, its kind, what it worked on (empty in a chat others
 * read), how it ended. `detail` — the number its details are asked by (`chat.step`), null — there are none.
 * spec: brief/client-app.md#подробности-шага (main repository)
 */
export type StepInfo = {
  tool: string; kind: string; target: string; note: string; reason: string; group: string; fold: boolean; approved: boolean; detail: number | null;
  /** what the model wrote before its actions, in a step of the kind `thought` (spec: brief/client-app.md#мысли-агента); what a subagent answered, in `report` */
  text?: string;
  /** the run the step belongs to; absent — an older agent */
  run?: number;
  /** the parts of the work given to subagents (spec: brief/client-app.md#ход-субагента) */
  parts?: WorkPart[];
};
/** A part of a delegation: the run it is opened by (null — not begun), what it is about ('' — not told here), how it goes. */
export type WorkPart = { run: number | null; goal: string; state: string };
/** A step of a turn; without `info` it came from a server that tells the title alone. */
export type Step = { id: string; title: string; state: StepState; info?: StepInfo; /** the number links name the step by, in the steps of a run */ row?: number };

export type ChatPayload =
  | { type: 'message'; message: ChatMessage }
  | { type: 'edit'; id: string; text: string; buttons: Button[][] | null }
  | { type: 'delete'; id: string }
  | { type: 'file'; id: string; kind: string; name: string; caption: string; contentBase64: string | null; file: string | null; size: number }
  | { type: 'stream.start'; stream: string; text: string }
  /** `from` — the seq of its first part: the server joins deltas it has not sent yet, numbered by the last (`seq`) */
  | { type: 'stream.delta'; stream: string; text: string; from: number }
  | { type: 'stream.step'; stream: string; step: string; title: string; state: StepState; info?: StepInfo }
  | { type: 'step.parts'; step: string; parts: WorkPart[] }
  | { type: 'stream.stop'; stream: string; text: string; message: string | null }
  /** `since` — when the turn began, ISO time; absent — not told */
  | { type: 'status'; status: string; since?: string }
  | { type: 'usage'; usage: Record<string, number | string> }
  | { type: 'ack'; id: string; clientId: string | null }
  | { type: 'answer'; callbackId: string; text: string | null; alert: boolean }
  /** the words of a voice of a person's message, recognized by the agent */
  | { type: 'transcript'; message: string; file: string; text: string }
  /** a message sent during a turn waits for the model, or the model has it (spec: brief/client-app.md#отзыв-сообщения) */
  /** `moved` — the model took it: it stands after all that was done by then, else where it was sent */
  | { type: 'note'; message: string; state: 'waiting'; moved?: undefined }
  | { type: 'note'; message: string; state: 'taken'; moved: boolean }
  | { type: 'typing' };

/** An event of a chat; `seq` — its number in the chat, null for those that carry none (ack, answer, typing). */
export type ChatEvent = ChatPayload & { chat: string; seq: number | null };

export type Notice =
  | { type: 'chats.changed' }
  /** a service of the agent came up or fell: ask the hello again (spec: brief/client-app.md#группы-возможностей) */
  | { type: 'agent.changed' }
  /** the projects the member sees changed: one created, deleted, renamed, given or taken away */
  | { type: 'projects.changed' }
  /** the model or the effort chosen for a chat changed, here or anywhere: read its header again */
  | { type: 'chat.choice'; chat: string }
  /** `window` — the window of the app the layout belongs to (spec: brief/client-app.md#окна-приложения) */
  | { type: 'layout.changed'; project: number | null; version: number; window: string }
  /** the windows of the app of the member changed: read them again */
  | { type: 'windows.changed' }
  /** the open nodes of the list changed on another device of the member */
  | { type: 'sidebar.changed'; version: number }
  /** a job the member sees changed: an open list of jobs reads itself again (spec: brief/client-app.md#задания-и-службы-в-приложении) */
  /** `ended` — a run of it ended with something to look at, in this project (null — in none) */
  | { type: 'jobs.changed'; job: number; project: number | null; ended: boolean }
  /** something a panel of a context shows changed: read its list again (spec: brief/client-app.md#события-панелей) */
  | { type: 'panel.changed'; kind: 'daemons' | 'subagents' | 'browser' | 'skills' | 'mcp' | 'machines' | 'files'; context: string };

const id = (v: unknown): string | null => {
  const s = str(v, MAX_ID);
  return s === null || s === '' ? null : s;
};

export function decodeButtons(v: unknown): Button[][] | null {
  if (v === undefined || v === null) {
    return [];
  }
  if (!Array.isArray(v) || v.length > MAX_ROWS) {
    return null;
  }
  const rows: Button[][] = [];
  for (const row of v) {
    if (!Array.isArray(row) || row.length > MAX_IN_ROW) {
      return null;
    }
    const out: Button[] = [];
    for (const b of row) {
      const text = isObj(b) ? str(b.text, MAX_BUTTON) : null;
      const data = isObj(b) ? str(b.data, MAX_BUTTON) : null;
      if (text === null || data === null) {
        return null;
      }
      out.push({ text, data });
    }
    rows.push(out);
  }
  return rows;
}

export function decodeFiles(v: unknown): FileRef[] | null {
  if (v === undefined || v === null) {
    return [];
  }
  if (!Array.isArray(v) || v.length > MAX_FILES) {
    return null;
  }
  const out: FileRef[] = [];
  for (const f of v) {
    if (!isObj(f)) {
      return null;
    }
    const name = str(f.name, MAX_NAME);
    const mime = optStr(f.mime, 255);
    const size = f.size === undefined || f.size === null ? 0 : int(f.size, 0);
    const file = optStr(f.file, MAX_ID);
    const kind = f.kind === undefined || f.kind === null ? null : str(f.kind, 32);
    const duration = f.duration === undefined || f.duration === null ? null : int(f.duration, 0);
    const transcript = optStr(f.transcript, MAX_TRANSCRIPT);
    if (name === null || mime === undefined || size === null || file === undefined || duration === undefined || transcript === undefined) {
      return null;
    }
    out.push({ name, mime, size, file, ...(kind === null ? {} : { kind }), ...(duration === null ? {} : { duration }), ...(transcript === null ? {} : { transcript }) });
  }
  return out;
}

/**
 * A message in any of its three shapes: the bot's live message (`reply_to`, `buttons`), a member's published one
 * (`from`, `member`, `name`, `files`), and the item of a page of the history or a place (`author`, `replyTo`, `at`).
 */
export function decodeMessage(p: Obj, agentName = ''): ChatMessage | null {
  const mid = id(p.id);
  const text = p.text === undefined || p.text === null ? '' : str(p.text, MAX_MESSAGE_TEXT);
  const replyTo = optStr(p.replyTo ?? p.reply_to, MAX_ID);
  const buttons = decodeButtons(p.buttons);
  const files = decodeFiles(p.files);
  const at = optStr(p.at, MAX_TIME);
  const editedAt = optStr(p.editedAt, MAX_TIME);
  const member = p.member === undefined || p.member === null ? null : int(p.member, 1);
  const name = p.name === undefined || p.name === null ? null : str(p.name, MAX_NAME);
  if (mid === null || text === null || replyTo === undefined || buttons === null || files === null || at === undefined
    || editedAt === undefined || (p.member !== undefined && p.member !== null && member === null)
    || (p.name !== undefined && p.name !== null && name === null)) {
    return null;
  }
  let author: Author;
  if (p.author !== undefined) {
    if (p.author !== 'bot' && p.author !== 'person') {
      return null;
    }
    author = p.author;
  } else {
    // a live message: a member's carries who sent it, the bot's does not
    author = p.from !== undefined ? 'person' : 'bot';
  }
  const quote = replyTo === null ? null : optStr(p.quote, MAX_QUOTE);
  const row = p.row === undefined || p.row === null ? null : int(p.row, 1);
  return { id: mid, author, member, name: name ?? (author === 'bot' ? agentName : ''), text, replyTo, buttons, files, at, editedAt, ...(typeof quote === 'string' && quote !== '' ? { quote } : {}), ...(row === null ? {} : { row }), ...steps(p.steps) };
}

const STEP_STATES: ReadonlySet<string> = new Set(['running', 'done', 'failed']);

const MAX_STEPS_OF = 1000;
const MAX_THOUGHT = 20_000;

const MAX_PARTS = 32;

function workParts(v: unknown): WorkPart[] {
  return (Array.isArray(v) ? v.slice(0, MAX_PARTS) as unknown[] : []).flatMap(p => (isObj(p) ? [{ run: int(p.run, 1), goal: str(p.goal, 1000) ?? '', state: str(p.state, 20) ?? '' }] : []));
}

function decodeInfo(p: Obj): StepInfo | null {
  const tool = str(p.tool, 200);
  const kind = str(p.kind, 32);
  if (tool === null || kind === null) {
    return null;
  }
  const text = (v: unknown, max: number): string => str(v, max) ?? '';
  const words = kind === 'thought' || kind === 'report' ? text(p.text, MAX_THOUGHT) : '';
  const run = int(p.run, 1);
  return {
    tool, kind, target: text(p.target, 1000), note: text(p.note, 200), reason: text(p.reason, 1000), group: text(p.group, 200),
    fold: p.fold === true, approved: p.approved === true, detail: int(p.detail, 1), ...(words === '' ? {} : { text: words }), ...(run === null ? {} : { run }),
    ...(p.parts === undefined ? {} : { parts: workParts(p.parts) }),
  };
}

/** The steps of a message of the history; a wrong one is left out, the message stays. */
export function steps(v: unknown): { steps?: Step[] } {
  if (!Array.isArray(v)) {
    return {};
  }
  const out: Step[] = [];
  for (const s of v.slice(-MAX_STEPS_OF) as unknown[]) {
    const info = isObj(s) ? decodeInfo(s) : null;
    const step = isObj(s) ? id(s.step) : null;
    const row = isObj(s) ? int(s.row, 1) : null;
    if (isObj(s) && info !== null && step !== null && typeof s.state === 'string' && STEP_STATES.has(s.state)) {
      out.push({ id: step, title: info.target === '' ? info.tool : `${info.tool}(${info.target})`, state: s.state as StepState, info, ...(row === null ? {} : { row }) });
    }
  }
  return out.length === 0 ? {} : { steps: out };
}

function decodePayload(type: string, p: Obj, seq: number | null): ChatPayload | null {
  switch (type) {
    case 'message': {
      const message = decodeMessage(p);
      return message === null ? null : { type, message };
    }
    case 'edit': {
      const mid = id(p.id);
      const text = str(p.text, MAX_MESSAGE_TEXT);
      const buttons = p.buttons === undefined ? null : decodeButtons(p.buttons);
      return mid === null || text === null || (p.buttons !== undefined && buttons === null) ? null : { type, id: mid, text, buttons };
    }
    case 'delete': {
      const mid = id(p.id);
      return mid === null ? null : { type, id: mid };
    }
    case 'file': {
      const mid = id(p.id);
      const kind = p.kind === undefined ? 'document' : str(p.kind, 32);
      const name = str(p.name, MAX_NAME);
      const caption = optStr(p.caption, MAX_MESSAGE_TEXT);
      const content = optStr(p.content_base64, MAX_INLINE);
      const file = optStr(p.file, MAX_ID);
      if (mid === null || kind === null || name === null || caption === undefined || content === undefined || file === undefined
        || (content !== null && !/^[A-Za-z0-9+/]*={0,2}$/.test(content))) {
        return null;
      }
      // a file too big for an event comes without its content: it is asked for by its id (files.get)
      const size = content === null ? int(p.size, 0) ?? 0 : Math.floor(content.length * 3 / 4);
      return { type, id: mid, kind, name, caption: caption ?? '', contentBase64: content, file: content === null ? file ?? mid : file, size };
    }
    case 'stream.start': {
      const stream = id(p.stream);
      const text = p.text === undefined ? '' : str(p.text, MAX_MESSAGE_TEXT);
      return stream === null || text === null ? null : { type, stream, text };
    }
    case 'stream.delta': {
      const stream = id(p.stream);
      const text = p.text === undefined ? '' : str(p.text, MAX_DELTA_TEXT);
      const from = p.from === undefined ? seq : int(p.from, 1);
      // a joined delta starts at or before its own number
      return stream === null || text === null || from === null || seq === null || from > seq ? null : { type, stream, text, from };
    }
    case 'stream.step': {
      const stream = id(p.stream);
      const step = id(p.step);
      const title = str(p.title, 2000);
      const state = typeof p.state === 'string' && STEP_STATES.has(p.state) ? (p.state as StepState) : null;
      const info = decodeInfo(p);
      return stream === null || step === null || title === null || state === null ? null : { type, stream, step, title, state, ...(info === null ? {} : { info }) };
    }
    case 'step.parts': {
      const step = id(p.step);
      return step === null || !Array.isArray(p.parts) ? null : { type, step, parts: workParts(p.parts) };
    }
    case 'stream.stop': {
      const stream = id(p.stream);
      const text = p.text === undefined ? '' : str(p.text, MAX_MESSAGE_TEXT);
      const message = optStr(p.message, MAX_ID);
      return stream === null || text === null || message === undefined ? null : { type, stream, text, message };
    }
    case 'status': {
      const status = str(p.status, 32);
      return status === null || !/^[a-z_]+$/.test(status) ? null : { type, status, ...(typeof p.since === 'string' && p.since.length <= MAX_TIME ? { since: p.since } : {}) };
    }
    case 'usage': {
      const keys = Object.keys(p);
      if (keys.length > MAX_USAGE_KEYS) {
        return null;
      }
      const usage: Record<string, number | string> = {};
      for (const key of keys) {
        const value = p[key];
        if (key.length > 64 || !(typeof value === 'number' && Number.isFinite(value)) && str(value, 200) === null) {
          return null;
        }
        usage[key] = value as number | string;
      }
      return { type, usage };
    }
    case 'ack': {
      const mid = id(p.id);
      const clientId = optStr(p.clientId, 64);
      return mid === null || clientId === undefined ? null : { type, id: mid, clientId };
    }
    case 'answer': {
      const callbackId = id(p.callback_id);
      const text = optStr(p.text, 2000);
      const alert = p.alert === undefined ? false : bool(p.alert);
      return callbackId === null || text === undefined || alert === null ? null : { type, callbackId, text, alert };
    }
    case 'transcript': {
      const message = id(p.message);
      const file = id(p.file);
      const text = str(p.text, MAX_TRANSCRIPT);
      return message === null || file === null || text === null ? null : { type, message, file, text };
    }
    case 'note': {
      const message = id(p.message);
      const state = p.state === 'waiting' || p.state === 'taken' ? p.state : null;
      return message === null || state === null ? null : state === 'waiting' ? { type, message, state } : { type, message, state, moved: p.moved === true };
    }
    case 'typing':
      return { type };
    default:
      return null;
  }
}

/** The params of `chat.event`; null — not an event this client knows, or a field is wrong. */
export function decodeEvent(params: unknown): ChatEvent | null {
  if (!isObj(params) || !isObj(params.payload)) {
    return null;
  }
  const chat = str(params.chat, MAX_CHAT);
  const type = str(params.type, 32);
  const seq = params.seq === undefined ? null : int(params.seq, 1);
  if (chat === null || chat === '' || type === null || (params.seq !== undefined && seq === null)) {
    return null;
  }
  const payload = decodePayload(type, params.payload, seq);
  if (payload === null) {
    return null;
  }
  // numbered events are those of the ring; a receipt, an answer to a press and typing never are
  const numbered = payload.type !== 'ack' && payload.type !== 'answer' && payload.type !== 'typing';
  if (numbered !== (seq !== null)) {
    return null;
  }
  return { ...payload, chat, seq };
}

/** A notification other than a chat event; null — unknown or malformed. */
const PANEL_EVENTS: Record<string, 'daemons' | 'subagents' | 'browser' | 'skills' | 'mcp' | 'machines' | 'files'> = {
  'daemons.changed': 'daemons', 'subagents.changed': 'subagents', 'browser.tabs.changed': 'browser', 'skills.changed': 'skills', 'mcp.changed': 'mcp',
  'machines.changed': 'machines', 'explorer.changed': 'files',
};

export function decodeNotice(method: string, params: unknown): Notice | null {
  if (method === 'agent.changed') {
    return { type: 'agent.changed' };
  }
  if (method === 'chats.changed') {
    return { type: 'chats.changed' };
  }
  if (method === 'projects.changed') {
    return { type: 'projects.changed' };
  }
  if (method === 'chat.choice' && isObj(params)) {
    const chat = typeof params.chat === 'string' && params.chat !== '' && params.chat.length <= 80 ? params.chat : null;
    return chat === null ? null : { type: 'chat.choice', chat };
  }
  if (method === 'sidebar.changed' && isObj(params)) {
    const version = int(params.version, 0);
    return version === null ? null : { type: 'sidebar.changed', version };
  }
  if (method === 'layout.changed' && isObj(params)) {
    const project = params.project === null || params.project === undefined ? null : int(params.project, 1);
    const version = int(params.version, 0);
    const window = params.window === undefined ? 'main' : typeof params.window === 'string' && /^[a-z0-9-]{1,32}$/.test(params.window) ? params.window : null;
    return version === null || window === null || (params.project !== null && params.project !== undefined && project === null) ? null : { type: 'layout.changed', project, version, window };
  }
  if (method === 'windows.changed') {
    return { type: 'windows.changed' };
  }
  if (method === 'jobs.changed' && isObj(params)) {
    const job = int(params.job, 1);
    return job === null ? null : { type: 'jobs.changed', job, project: int(params.project, 1), ended: params.ended === true };
  }
  const panel = Object.hasOwn(PANEL_EVENTS, method) ? PANEL_EVENTS[method] : undefined;
  if (panel !== undefined && isObj(params) && typeof params.context === 'string' && /^(member:\d{1,10}|project:\d{1,10}|global)$/.test(params.context)) {
    return { type: 'panel.changed', kind: panel, context: params.context };
  }
  return null;
}
