// The order of a chat: which steps stand over which message. A step belongs over the first message that came after it;
// with no such message it is in the tail of the chat, after its last message. What a person sends while a turn goes on
// is held apart, under the tail, until the model takes it or the turn is over: nothing done before is moved by it.
// The server keeps the same order in its history, so a page and what came live agree.
// spec: brief/client-app.md#порядок-ленты (main repository)
// ref: references/hermes-agent/apps/desktop/src/app/session/hooks/use-prompt-actions/rewind.ts@e96221fa:L494-L563
//      (appendMidTurnUserMessage, sealAcceptedCorrection) — what was shown is sealed above the message taken into the
//      turn; here its place is the moment the model took it, told by the server
import type { HistoryPage } from '../protocol/api.js';
import type { ChatMessage, Step, WorkPart } from '../protocol/events.js';
import type { Conversation } from './conversation.js';

/** A message of a person the chat draws under the tail; `before` — the steps that had ended when it was sent. */
export type Held = { id: string; before: string[] };

/** a step of no call (the context pressed, a wait): seen while it runs and kept by nobody */
const PASSING = /^[bw]\d+$/;

export const isThought = (s: Step): boolean => s.info?.kind === 'thought';

const over = (s: Step): boolean => s.state !== 'running';
const kept = (s: Step): boolean => over(s) && !PASSING.test(s.id);

export const isHeld = (c: Conversation, id: string): boolean => c.held.some(h => h.id === id);

/** The message with other steps over it. */
const withSteps = (m: ChatMessage, steps: Step[]): ChatMessage => {
  const next = { ...m, steps };
  if (steps.length === 0) {
    delete (next as Partial<ChatMessage>).steps;
  }
  return next;
};

/** Changes a message wherever it is kept; what stays as it was stays the same object. */
function changed(c: Conversation, id: string, change: (m: ChatMessage) => ChatMessage): Conversation {
  const map = (list: ChatMessage[]): ChatMessage[] => (list.some(m => m.id === id) ? list.map(m => (m.id === id ? change(m) : m)) : list);
  return { ...c, messages: map(c.messages), late: map(c.late) };
}

const find = (c: Conversation, id: string): ChatMessage | undefined => c.messages.find(m => m.id === id) ?? c.late.find(m => m.id === id);

/** What has ended leaves the tail for the message; what runs stays. */
export function takenByMessage(c: Conversation, message: ChatMessage): [Conversation, ChatMessage] {
  const steps = c.tail.filter(kept);
  return [c.tail.some(over) ? { ...c, tail: c.tail.filter(s => !over(s)) } : c, steps.length === 0 ? message : withSteps(message, [...(message.steps ?? []), ...steps])];
}

/** Steps with no message over them any more go to the next one that is not held, or to the beginning of the tail. */
function passedOn(c: Conversation, steps: Step[], after: string): Conversation {
  if (steps.length === 0) {
    return c;
  }
  const all = [...c.messages, ...c.late];
  const next = all.slice(all.findIndex(m => m.id === after) + 1).find(m => !isHeld(c, m.id));
  return next === undefined ? { ...c, tail: [...steps, ...c.tail] } : changed(c, next.id, m => withSteps(m, [...steps, ...(m.steps ?? [])]));
}

/** A held message stands where it was sent: the steps that had ended by then are over it. */
function settled(c: Conversation, id: string): Conversation {
  const held = c.held.find(h => h.id === id);
  if (held === undefined) {
    return c;
  }
  const own = new Set(held.before);
  const all = [...c.messages, ...c.late];
  // a message that came meanwhile may have taken them
  const later = all.slice(all.findIndex(m => m.id === id) + 1).filter(m => m.steps?.some(s => own.has(s.id)));
  const steps = [...later.flatMap(m => m.steps!), ...c.tail].filter(s => own.has(s.id) && kept(s));
  let next: Conversation = { ...c, held: c.held.filter(h => h.id !== id), tail: c.tail.filter(s => !own.has(s.id)) };
  for (const m of later) {
    next = changed(next, m.id, x => withSteps(x, x.steps!.filter(s => !own.has(s.id))));
  }
  return steps.length === 0 ? next : changed(next, id, m => withSteps(m, [...(m.steps ?? []), ...steps]));
}

/** The held messages the agent did not say wait take their places. */
export const settledAll = (c: Conversation): Conversation => c.held.filter(h => !c.waiting.includes(h.id)).reduce((x, h) => settled(x, h.id), c);

/** A message is held: it is under the tail and has nothing over it. */
export function held(c: Conversation, id: string): Conversation {
  const m = find(c, id);
  if (m === undefined || isHeld(c, id)) {
    return c;
  }
  const steps = m.steps ?? [];
  const next = { ...changed(c, id, x => withSteps(x, [])), held: [...c.held, { id, before: (steps.length === 0 ? c.tail.filter(kept) : steps).map(s => s.id) }] };
  return passedOn(next, steps, id);
}

/** The model has the message, or it waits no more; `moved` — it stands after all that was done by then. */
export function noteTaken(c: Conversation, id: string, moved: boolean): Conversation {
  const known = { ...c, waiting: c.waiting.filter(w => w !== id) };
  const m = find(c, id);
  if (m === undefined || !moved) {
    return settled(known, id);
  }
  // it leaves its place first: what others held is settled without it
  const steps = m.steps ?? [];
  const free = settledAll({ ...passedOn(known, steps, id), held: c.held.filter(h => h.id !== id) });
  const out = { ...free, messages: free.messages.filter(x => x.id !== id), late: free.late.filter(x => x.id !== id) };
  // the row it was read with is not its row any more
  const bare = withSteps(m, []);
  delete bare.row;
  const [rest, taken] = takenByMessage(out, bare);
  return c.messages.some(x => x.id === id) && c.newer === null ? { ...rest, messages: [...rest.messages, taken] }
    : { ...rest, late: [...rest.late, taken] };
}

/** A message is gone: the steps over the agent's own go with it, those over a person's stay in the chat. */
export function withoutMessage(c: Conversation, id: string): Conversation {
  const m = find(c, id);
  const next = m === undefined || m.author === 'bot' ? c : passedOn(c, m.steps ?? [], id);
  return {
    ...next, messages: next.messages.filter(x => x.id !== id), late: next.late.some(x => x.id === id) ? next.late.filter(x => x.id !== id) : next.late,
    waiting: next.waiting.filter(w => w !== id), held: next.held.filter(h => h.id !== id),
  };
}

/** Puts a step where it already is — the tail, a message — or at the end of the tail. */
export function stepped(c: Conversation, step: Step, max: number): Conversation {
  if (c.tail.some(s => s.id === step.id)) {
    return { ...c, tail: c.tail.map(s => (s.id === step.id ? step : s)) };
  }
  const at = PASSING.test(step.id) ? undefined : c.messages.findLast(m => m.steps?.some(s => s.id === step.id));
  return at === undefined ? { ...c, tail: [...c.tail, step].slice(-max) } : changed(c, at.id, m => withSteps(m, m.steps!.map(s => (s.id === step.id ? step : s))));
}

/** How the parts given to subagents go: in the step that gave them, wherever it stands; a step not known is left. */
export function partsTold(c: Conversation, id: string, parts: WorkPart[]): Conversation {
  const step = [...c.tail, ...c.messages.flatMap(m => m.steps ?? []), ...c.late.flatMap(m => m.steps ?? [])].find(s => s.id === id);
  if (step?.info === undefined) {
    return c;
  }
  const next: Step = { ...step, info: { ...step.info, parts } };
  const swap = (list: Step[]): Step[] => list.map(s => (s.id === id ? next : s));
  const at = c.tail.some(s => s.id === id) ? null : [...c.messages, ...c.late].find(m => m.steps?.some(s => s.id === id) === true) ?? null;
  return at === null ? { ...c, tail: swap(c.tail) } : changed(c, at.id, m => withSteps(m, swap(m.steps ?? [])));
}

/** The turn is over: what is in the tail has ended, and nobody is waited for. */
export const turnOver = (c: Conversation): Conversation => {
  const next = settledAll(c);
  return next.tail.every(kept) ? next : { ...next, tail: next.tail.filter(kept) };
};

/**
 * The end of the chat as a page tells it: its tail stands instead of the live one. A step the page saw running may have
 * ended since, and those after the last one it knows are newer than it. `after` — what came live and is not on the page:
 * what the page still had in the tail is over the first of them. `asked` — the live steps when the page was asked for:
 * with no step in common, the others came while it was on its way.
 */
export function endLoaded(c: Conversation, page: HistoryPage, after: ChatMessage[], asked?: ReadonlySet<string>): Conversation {
  const live = new Map(c.tail.map(s => [s.id, s] as const));
  const told = page.tail ?? [];
  const known = new Set([...told, ...page.items.flatMap(m => m.steps ?? [])].map(s => s.id));
  const elsewhere = new Set(after.flatMap(m => m.steps ?? []).map(s => s.id));
  const last = page.tail === undefined ? -1 : c.tail.findLastIndex(s => known.has(s.id));
  // the tail began anew under a message the page does not have: all of it is newer
  const newer = page.tail === undefined ? [] : last !== -1 ? c.tail.slice(last + 1)
    : [...known].some(k => elsewhere.has(k)) ? c.tail : asked === undefined ? [] : c.tail.filter(s => !asked.has(s.id));
  const tail = told.map(s => (over(s) ? s : live.get(s.id) ?? s)).filter(s => !elsewhere.has(s.id));
  // only the newest page tells who waits; another one that reaches the end leaves what is known
  const waiting = page.waiting === undefined ? c.waiting : [...page.waiting, ...c.waiting.filter(w => after.some(m => m.id === w))];
  const stays = c.held.filter(h => after.some(m => m.id === h.id));
  const next: Conversation = {
    ...c, waiting,
    held: [...waiting.filter(w => !stays.some(h => h.id === w)).map(w => c.held.find(h => h.id === w) ?? { id: w, before: [] }), ...stays],
  };
  const first = after.find(m => !isHeld(next, m.id));
  const above = first === undefined ? [] : tail.filter(s => kept(s) && !live.has(s.id));
  const own = new Set(above.map(s => s.id));
  const out = { ...next, tail: [...tail.filter(s => !own.has(s.id)), ...newer] };
  return first === undefined || above.length === 0 ? out : changed(out, first.id, m => withSteps(m, [...above, ...(m.steps ?? [])]));
}
