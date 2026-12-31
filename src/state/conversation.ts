// One chat as the client shows it: the pages of the history and the live events merged by message id, the drafts of
// the answer streams merged by stream id with their steps, the state of the agent and the last usage. Plain functions
// that return a new value and never change the old one: Vue wraps them later (shallowRef), the tests call them as is.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#вид-чат (main repository)
import type { HistoryPage } from '../protocol/api.js';
import type { ChatEvent, ChatMessage, Step } from '../protocol/events.js';
import { endLoaded, held, isThought, noteTaken, partsTold, settledAll, stepped, takenByMessage, turnOver, withoutMessage, type Held } from './tail.js';

export type { Step } from '../protocol/events.js';
export { isThought } from './tail.js';

/** bounds of a conversation in memory */
export const MAX_MESSAGES = 20_000;
/**
 * How many messages a conversation shows at once: past it the far end goes and is loaded again by pages.
 * spec: brief/client-app.md#окно-ленты (main repository)
 */
export const WINDOW = 400;
/** what came while the window was away from the end and may not be on the last page yet */
const LATE = 50;
const MISSED_MAX = 999;
export const MAX_STREAM_TEXT = 140_000;
export const MAX_STEPS = 1000;
const MAX_STREAMS = 100;

export type StreamDraft = {
  id: string;
  text: string;
  /** the stream ended: its text became the message `message` (null — the answer follows as messages) */
  done: boolean;
  message: string | null;
};

export type Conversation = {
  chat: string;
  /** oldest first, one per id */
  messages: ChatMessage[];
  /** the cursor of the older page; null — there is none; undefined — no page was loaded yet */
  older: number | null | undefined;
  /** the cursor of the newer page; null — the window reaches the end, and what comes live is shown */
  newer: number | null;
  /** how many messages came while the window was away from the end */
  missed: number;
  /** the last of them, joined when the window reaches the end */
  late: ChatMessage[];
  /** streams in the order they started */
  streams: StreamDraft[];
  status: string;
  /** when the turn that goes on began, by this device's clock; null — not known */
  since: number | null;
  usage: Record<string, number | string> | null;
  /** the messages sent during a turn the model has not got yet (spec: brief/client-app.md#отзыв-сообщения) */
  waiting: string[];
  /** messages of people drawn under the tail: sent while a turn goes on, not yet in their place */
  held: Held[];
  /** the actions and thoughts after the last message, those that run too (spec: brief/client-app.md#порядок-ленты) */
  tail: Step[];
  /** the last answer to a press of a button */
  answer: { text: string; alert: boolean } | null;
};

export const emptyConversation = (chat: string): Conversation =>
  ({ chat, messages: [], older: undefined, newer: null, missed: 0, late: [], streams: [], status: 'idle', since: null, usage: null, waiting: [], held: [], tail: [], answer: null });

/**
 * The messages of a conversation within the bound. Past it the oldest go, and with them the cursor of the older page:
 * it pointed past what was dropped, so the history ends there rather than showing a gap.
 */
function withMessages(c: Conversation, messages: ChatMessage[], older = c.older): Conversation {
  return messages.length > MAX_MESSAGES
    ? { ...c, messages: messages.slice(messages.length - MAX_MESSAGES), older: null }
    : { ...c, messages, older };
}

/** The newest message at or before `from` that names its row: a place the window can be cut at. */
function rowAt(messages: ChatMessage[], from: number): number {
  let at = Math.min(from, messages.length - 1);
  while (at >= 0 && messages[at]!.row === undefined) {
    at--;
  }
  return at;
}

/**
 * The oldest messages go once there are more than `over`: the window starts at a message that names its row, which
 * becomes the cursor of the older page. A live message of a chat of the app names no row, so the cut is at the
 * nearest message before; with no such message the old bound holds.
 */
function oldestGone(c: Conversation, messages: ChatMessage[], over = WINDOW): Conversation {
  if (messages.length <= over) {
    return { ...c, messages };
  }
  const at = rowAt(messages, messages.length - WINDOW);
  return at <= 0 ? withMessages(c, messages) : { ...c, messages: messages.slice(at), older: messages[at]!.row! };
}

/** The newest messages go past the window: its last message names the row the newer pages go on from. */
function newestGone(c: Conversation, messages: ChatMessage[], older: number | null): Conversation | null {
  const at = rowAt(messages, WINDOW - 1);
  return at === -1 ? null : { ...c, messages: messages.slice(0, at + 1), older, newer: messages[at]!.row!, missed: 0, late: [] };
}

/** Adds or replaces a message by its id; a new one goes last. */
function upsert(c: Conversation, message: ChatMessage): Conversation {
  const at = c.messages.findIndex(m => m.id === message.id);
  if (at === -1) {
    if (c.newer !== null) {
      // the window is away from the end: the message is on a newer page, the person is told there is one
      return { ...c, missed: Math.min(MISSED_MAX, c.missed + 1), late: [...c.late.filter(m => m.id !== message.id), message].slice(-LATE) };
    }
    // twice the window before the cut, so who reads near the top is not moved by every message
    return oldestGone(c, [...c.messages, message], 2 * WINDOW);
  }
  const next = c.messages.slice();
  // a live event carries no time and no steps: those of the page stay
  const steps = message.steps ?? c.messages[at]!.steps;
  next[at] = { ...message, at: message.at ?? c.messages[at]!.at, ...(steps === undefined ? {} : { steps }) };
  return { ...c, messages: next };
}

/** A message takes its place at the end of the chat, with what was done before it over it. */
function placed(c: Conversation, message: ChatMessage): Conversation {
  if (c.messages.some(m => m.id === message.id) || c.late.some(m => m.id === message.id)) {
    return upsert(c, message);
  }
  const [rest, taken] = takenByMessage(settledAll(c), message);
  return upsert(rest, taken);
}

/** The clocks of the server and of this device may differ: a turn never began in the future. */
function sinceOf(at: string | undefined): number | null {
  const t = at === undefined ? NaN : Date.parse(at);
  return Number.isNaN(t) ? null : Math.min(t, Date.now());
}

function updateStream(c: Conversation, id: string, change: (s: StreamDraft) => StreamDraft): Conversation {
  const at = c.streams.findIndex(s => s.id === id);
  const current = at === -1 ? { id, text: '', done: false, message: null } : c.streams[at]!;
  const updated = change(current);
  const streams = at === -1 ? [...c.streams, updated].slice(-MAX_STREAMS) : c.streams.map((s, i) => (i === at ? updated : s));
  return { ...c, streams };
}

/** A page of the history. The newest page (`older` false) is a snapshot: it replaces what the chat showed. */
export function pageLoaded(c: Conversation, page: HistoryPage, older: boolean, asked?: ReadonlySet<string>): Conversation {
  if (!older) {
    // what came live and is not on the page stays after it (it came after the page was answered); streams that did
    // not end are lost with the snapshot
    const ids = new Set(page.items.map(m => m.id));
    const after = [...c.messages, ...c.late].filter(m => !ids.has(m.id) && m.at === null);
    // an end of the work missed while away is told by the page; an agent that does not say leaves what is known
    // a card that waits for a decision is told over it: the turn goes on, but the person comes first
    const since = page.working === undefined || page.working === null ? null : earlier(c, sinceOf(page.working));
    const work = page.card === true ? { status: 'waiting' as const, since }
      : page.working === undefined ? {} : page.working === null ? { status: 'idle' as const, since: null } : { status: 'working' as const, since };
    const next = withMessages({ ...c, ...work, newer: null, missed: 0, late: [], streams: c.streams.filter(s => s.done) }, [...page.items, ...after], page.next);
    return endLoaded(next, page, after, asked);
  }
  const known = new Set(c.messages.map(m => m.id));
  const fresh = page.items.filter(m => !known.has(m.id));
  if (fresh.length + c.messages.length > WINDOW) {
    const cut = newestGone(c, [...fresh, ...c.messages], page.next);
    if (cut !== null) {
      return cut;
    }
  }
  const room = MAX_MESSAGES - c.messages.length;
  if (fresh.length > room) {
    // only the newest of the page fit next to what is shown: there is no older page after them
    return { ...c, messages: [...fresh.slice(fresh.length - Math.max(0, room)), ...c.messages], older: null };
  }
  return { ...c, messages: [...fresh, ...c.messages], older: page.next };
}

/**
 * The page after the row `after`. An answer for another place of the window (the window moved or reached the end
 * meanwhile) changes nothing. At the end of the history what came live meanwhile is joined, and the feed lives again.
 */
export function newerLoaded(c: Conversation, page: HistoryPage, after: number): Conversation {
  if (c.newer !== after) {
    return c;
  }
  const known = new Set(c.messages.map(m => m.id));
  const fresh = page.items.filter(m => !known.has(m.id));
  const prev = page.prev ?? null;
  if (prev !== null && fresh.length === 0) {
    // a page that brought nothing new and still names a newer one would be asked for ever
    return { ...c, newer: null, missed: 0, late: [] };
  }
  const ids = new Set([...known, ...fresh.map(m => m.id)]);
  const late = prev === null ? c.late.filter(m => !ids.has(m.id)) : [];
  const next = { ...c, newer: prev, missed: prev === null ? 0 : c.missed, late: prev === null ? [] : c.late, messages: [...c.messages, ...fresh, ...late] };
  const ended = prev === null && page.tail !== undefined ? endLoaded(next, page, late) : next;
  return oldestGone(ended, ended.messages);
}

/**
 * The page that ends with a message the window does not show (a reply to it was clicked): the window moves there.
 * A page with a newer one after it leaves the window away from the end; an empty page — the message is gone.
 */
export function aroundLoaded(c: Conversation, page: HistoryPage): Conversation {
  if (page.items.length === 0) {
    return c;
  }
  const prev = page.prev ?? null;
  const next = { ...c, messages: page.items, older: page.next, newer: prev, missed: prev === null ? 0 : c.missed, late: prev === null ? [] : c.late };
  return prev === null && page.tail !== undefined ? endLoaded(next, page, []) : next;
}

/** While a turn goes on its beginning does not move later: the agent restarted, not the turn. */
const earlier = (c: Conversation, since: number | null): number | null =>
  (c.since === null || turnGoing(c) !== 'working' ? since : since === null ? c.since : Math.min(c.since, since));

/**
 * One event of the chat; the caller passes each event once (AppClient numbers them). `shared` — several people write
 * here, so a message during a turn is not for the agent until it says that it waits.
 */
export function eventApplied(c: Conversation, e: ChatEvent, agentName = '', shared = false): Conversation {
  switch (e.type) {
    case 'message': {
      if (e.message.author === 'bot') {
        return placed(c, e.message.name === '' ? { ...e.message, name: agentName } : e.message);
      }
      // the answer to a pressed button is about what was above: the next words of a person take it away
      const heard = { ...c, answer: null };
      const known = c.messages.some(m => m.id === e.message.id);
      if (!known && (c.waiting.includes(e.message.id) || (!shared && c.chat.startsWith('ws:') && turnGoing(c) === 'working'))) {
        return held(upsert(heard, e.message), e.message.id);
      }
      return placed(heard, e.message);
    }
    case 'edit': {
      const at = c.messages.findIndex(m => m.id === e.id);
      if (at === -1) {
        return c;
      }
      const old = c.messages[at]!;
      const messages = c.messages.slice();
      // a live edit carries no time: '' marks the message edited until a page gives the time
      messages[at] = { ...old, text: e.text, buttons: e.buttons ?? old.buttons, editedAt: old.editedAt ?? '' };
      return { ...c, messages };
    }
    case 'delete':
      return withoutMessage(c, e.id);
    case 'file':
      // a file of the bot is fetched by the id of its message (files.get): the content of the event is not kept
      return placed(c, {
        id: e.id, author: 'bot', member: null, name: agentName, text: e.caption, replyTo: null, buttons: [],
        files: [{ name: e.name, mime: null, size: e.size, file: e.file ?? e.id, kind: e.kind }],
        at: null, editedAt: null,
      });
    case 'stream.start':
      return updateStream(c, e.stream, s => ({ ...s, text: e.text.slice(0, MAX_STREAM_TEXT), done: false }));
    case 'stream.delta':
      // a stream whose start was not seen (it began before a snapshot) has no draft: its end brings the whole text
      if (!c.streams.some(x => x.id === e.stream)) {
        return c;
      }
      return updateStream(c, e.stream, s => (s.done ? s : { ...s, text: (s.text + e.text).slice(0, MAX_STREAM_TEXT) }));
    case 'stream.step': {
      const step: Step = { id: e.step, title: e.title, state: e.state, ...(e.info === undefined ? {} : { info: e.info }) };
      // what the model wrote before its actions is a thought now: the answer is written anew
      return stepped(updateStream(c, e.stream, s => (isThought(step) ? { ...s, text: '' } : s)), step, MAX_STEPS);
    }
    case 'step.parts':
      return partsTold(c, e.step, e.parts);
    case 'stream.stop': {
      // the text of the end replaces the draft; it became the bot's message, or the answer follows as messages
      const next = updateStream(c, e.stream, s => ({ ...s, text: e.message === null ? '' : e.text, done: true, message: e.message }));
      if (e.message === null || e.text === '') {
        return next;
      }
      return placed(next, { id: e.message, author: 'bot', member: null, name: agentName, text: e.text, replyTo: null, buttons: [], files: [], at: null, editedAt: null });
    }
    case 'status':
      return e.status === 'working' || e.status === 'waiting'
        ? { ...c, status: e.status, since: e.status === 'working' ? earlier(c, sinceOf(e.since)) : c.since }
        : turnOver({ ...c, status: e.status, since: null });
    case 'usage':
      return { ...c, usage: e.usage };
    case 'answer':
      return e.text === null || e.text === '' ? c : { ...c, answer: { text: e.text, alert: e.alert } };
    case 'transcript': {
      // the words go to the file of the message they were said in; a message not shown here waits for its page
      const at = c.messages.findIndex(m => m.id === e.message);
      if (at === -1) {
        return c;
      }
      const old = c.messages[at]!;
      const messages = c.messages.slice();
      messages[at] = { ...old, files: old.files.map(f => (f.file === e.file ? { ...f, transcript: e.text } : f)) };
      return { ...c, messages };
    }
    case 'note':
      return e.state === 'waiting' ? held({ ...c, waiting: [...c.waiting.filter(w => w !== e.message), e.message] }, e.message) : noteTaken(c, e.message, e.moved);
    case 'ack':
    case 'typing':
      return c;
  }
}

/** Of the messages asked back (`asked`) those of `gone` left the chat, the rest are with the agent. */
export const takenBack = (c: Conversation, asked: string[], gone: string[]): Conversation =>
  gone.reduce(withoutMessage, { ...c, waiting: c.waiting.filter(w => !asked.includes(w)) });

/** The draft of a stream that has not ended, if any: the answer being written. */
export const liveStream = (c: Conversation): StreamDraft | null => c.streams.findLast(s => !s.done) ?? null;

/** What the chat shows of the turn: a decision it waits for comes before the stream that stays open meanwhile. */
export const turnStatus = (c: Conversation): string => (c.status === 'waiting' ? 'waiting' : liveStream(c) !== null ? 'working' : c.status);

/** The same without the wait: a turn that waits for a decision goes on, so it is stopped and followed as any other. */
export const turnGoing = (c: Conversation): string => (turnStatus(c) === 'waiting' ? 'working' : turnStatus(c));
