// One chat as the client shows it: the pages of the history and the live events merged by message id, the drafts of
// the answer streams merged by stream id with their steps, the state of the agent and the last usage. Plain functions
// that return a new value and never change the old one: Vue wraps them later (shallowRef), the tests call them as is.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#вид-чат (main repository)
import type { HistoryPage } from '../protocol/api.js';
import type { ChatEvent, ChatMessage, Step } from '../protocol/events.js';

export type { Step } from '../protocol/events.js';

/** bounds of a conversation in memory */
export const MAX_MESSAGES = 20_000;
export const MAX_STREAM_TEXT = 140_000;
export const MAX_STEPS = 500;
const MAX_STREAMS = 100;

export type StreamDraft = {
  id: string;
  text: string;
  steps: Step[];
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
  /** streams in the order they started */
  streams: StreamDraft[];
  status: string;
  /** when the turn that goes on began, by this device's clock; null — not known */
  since: number | null;
  usage: Record<string, number | string> | null;
  /** the last answer to a press of a button */
  answer: { text: string; alert: boolean } | null;
};

export const emptyConversation = (chat: string): Conversation =>
  ({ chat, messages: [], older: undefined, streams: [], status: 'idle', since: null, usage: null, answer: null });

/**
 * The messages of a conversation within the bound. Past it the oldest go, and with them the cursor of the older page:
 * it pointed past what was dropped, so the history ends there rather than showing a gap.
 */
function withMessages(c: Conversation, messages: ChatMessage[], older = c.older): Conversation {
  return messages.length > MAX_MESSAGES
    ? { ...c, messages: messages.slice(messages.length - MAX_MESSAGES), older: null }
    : { ...c, messages, older };
}

/** Adds or replaces a message by its id; a new one goes last. */
function upsert(c: Conversation, message: ChatMessage): Conversation {
  const at = c.messages.findIndex(m => m.id === message.id);
  if (at === -1) {
    return withMessages(c, [...c.messages, message]);
  }
  const next = c.messages.slice();
  // a live event carries no time: the time of the page stays
  next[at] = { ...message, at: message.at ?? c.messages[at]!.at };
  return { ...c, messages: next };
}

/** The clocks of the server and of this device may differ: a turn never began in the future. */
function sinceOf(at: string | undefined): number | null {
  const t = at === undefined ? NaN : Date.parse(at);
  return Number.isNaN(t) ? null : Math.min(t, Date.now());
}

function updateStream(c: Conversation, id: string, change: (s: StreamDraft) => StreamDraft): Conversation {
  const at = c.streams.findIndex(s => s.id === id);
  const current = at === -1 ? { id, text: '', steps: [], done: false, message: null } : c.streams[at]!;
  const updated = change(current);
  const streams = at === -1 ? [...c.streams, updated].slice(-MAX_STREAMS) : c.streams.map((s, i) => (i === at ? updated : s));
  return { ...c, streams };
}

/** A page of the history. The newest page (`older` false) is a snapshot: it replaces what the chat showed. */
export function pageLoaded(c: Conversation, page: HistoryPage, older: boolean): Conversation {
  if (!older) {
    // what came live and is not on the page stays after it (it came after the page was answered); streams that did
    // not end are lost with the snapshot
    const ids = new Set(page.items.map(m => m.id));
    const after = c.messages.filter(m => !ids.has(m.id) && m.at === null);
    // an end of the work missed while away is told by the page; an agent that does not say leaves what is known
    const work = page.working === undefined ? {} : page.working === null ? { status: 'idle' as const, since: null } : { status: 'working' as const, since: sinceOf(page.working) };
    return withMessages({ ...c, ...work, streams: c.streams.filter(s => s.done) }, [...page.items, ...after], page.next);
  }
  const known = new Set(c.messages.map(m => m.id));
  const fresh = page.items.filter(m => !known.has(m.id));
  const room = MAX_MESSAGES - c.messages.length;
  if (fresh.length > room) {
    // only the newest of the page fit next to what is shown: there is no older page after them
    return { ...c, messages: [...fresh.slice(fresh.length - Math.max(0, room)), ...c.messages], older: null };
  }
  return { ...c, messages: [...fresh, ...c.messages], older: page.next };
}

/** One event of the chat; the caller passes each event once (AppClient numbers them). */
export function eventApplied(c: Conversation, e: ChatEvent, agentName = ''): Conversation {
  switch (e.type) {
    case 'message':
      return upsert(c, e.message.author === 'bot' && e.message.name === '' ? { ...e.message, name: agentName } : e.message);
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
      return { ...c, messages: c.messages.filter(m => m.id !== e.id) };
    case 'file':
      // a file of the bot is fetched by the id of its message (files.get): the content of the event is not kept
      return upsert(c, {
        id: e.id, author: 'bot', member: null, name: agentName, text: e.caption, replyTo: null, buttons: [],
        files: [{ name: e.name, mime: null, size: e.contentBase64 === null ? 0 : Math.floor(e.contentBase64.length * 3 / 4), file: e.file ?? e.id, kind: e.kind }],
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
    case 'stream.step':
      return updateStream(c, e.stream, s => {
        const at = s.steps.findIndex(x => x.id === e.step);
        const step: Step = { id: e.step, title: e.title, state: e.state, ...(e.info === undefined ? {} : { info: e.info }) };
        const steps = at === -1 ? [...s.steps, step].slice(-MAX_STEPS) : s.steps.map((x, i) => (i === at ? step : x));
        return { ...s, steps };
      });
    case 'stream.stop': {
      // the text of the end replaces the draft; it became the bot's message, or the answer follows as messages
      const next = updateStream(c, e.stream, s => ({ ...s, text: e.message === null ? '' : e.text, done: true, message: e.message }));
      if (e.message === null || e.text === '') {
        return next;
      }
      return upsert(next, { id: e.message, author: 'bot', member: null, name: agentName, text: e.text, replyTo: null, buttons: [], files: [], at: null, editedAt: null });
    }
    case 'status':
      return { ...c, status: e.status, since: e.status === 'working' ? sinceOf(e.since) : e.status === 'waiting' ? c.since : null };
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
    case 'ack':
    case 'typing':
      return c;
  }
}

/** The draft of a stream that has not ended, if any: the answer being written. */
export const liveStream = (c: Conversation): StreamDraft | null => c.streams.findLast(s => !s.done) ?? null;
