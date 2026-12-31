// What a feed of one chat needs whatever it looks like (the chat view, a console pane): its conversation, the answer
// being written and the sends without a receipt; a virtual list of its messages that loads the older pages as the
// top is reached (the place on screen stays) and keeps a chat at its end while it is there; a window that let its
// newest messages go loads them again at its bottom; the steps of finished
// turns; the commands after "/"; what the header of the chat shows.
// spec: brief/client-app.md#вид-чат (main repository)
import { useVirtualizer } from '@tanstack/vue-virtual';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import type { ChatInfo, ChatMessage, Command } from '../protocol/index.js';
import { emptyConversation, liveStream, own, pendingOf, type Conversation, type PendingSend, type Step, type StreamDraft } from '../state/index.js';
import type { Session } from './session.js';

/** closer than this to the bottom, new messages keep the view at the bottom; closer to the top, older ones load */
const STICK = 80;
/** milliseconds after a touch of the list during which its scroll is the person's */
const TOUCH = 600;
/** milliseconds without a change of the height after which a list stands still */
const STILL = 1500;

/** The steps over each message of a conversation. */
export function stepsByMessage(c: Conversation): Map<string, Step[]> {
  const out = new Map<string, Step[]>();
  for (const m of c.messages) {
    if (m.steps !== undefined) {
      out.set(m.id, m.steps);
    }
  }
  return out;
}

export type FeedOptions = { session: Session; chat: () => string; guess: number };

/**
 * The size of an element in the px of the layout, as scrollTop counts them. A console has its own zoom (CSS `zoom`):
 * getBoundingClientRect gives its rows zoomed while the scroll counts them unzoomed, and the list measured that way
 * drew the wrong rows — an empty screen with the text above it.
 * spec: brief/client-app.md#раскладка-панелей (main repository) — масштаб панели
 */
export const layoutHeight = (el: Element): number => (el instanceof HTMLElement ? el.offsetHeight : el.getBoundingClientRect().height);

/** The visible box of a scroll element in the px of its layout, told again as it resizes. */
export function observeLayoutRect(el: HTMLElement | null, cb: (rect: { width: number; height: number }) => void): (() => void) | undefined {
  if (el === null) {
    return undefined;
  }
  const read = (): void => cb({ width: el.clientWidth, height: el.clientHeight });
  read();
  if (typeof ResizeObserver === 'undefined') {
    return undefined;
  }
  const watcher = new ResizeObserver(read);
  watcher.observe(el);
  return () => watcher.disconnect();
}

export function useFeed(o: FeedOptions) {
  const agent = computed(() => o.session.agent.value);
  const conversation: ComputedRef<Conversation> = computed(() => own(agent.value.conversations, o.chat()) ?? emptyConversation(o.chat()));
  const draft: ComputedRef<StreamDraft | null> = computed(() => liveStream(conversation.value));
  const sends: ComputedRef<PendingSend[]> = computed(() => pendingOf(agent.value, o.chat()).filter(p => p.status !== 'sent'));
  // a message sent during a turn is no part of the list until it has its place: it is drawn under the work
  // spec: brief/client-app.md#порядок-ленты (main repository)
  const apart = computed(() => new Set(conversation.value.held.map(h => h.id)));
  const messages = computed(() => (apart.value.size === 0 ? conversation.value.messages : conversation.value.messages.filter(m => !apart.value.has(m.id))));
  /** the messages under the work; `waiting` — the agent has not read it */
  const under = computed(() => conversation.value.messages.filter(m => apart.value.has(m.id)).map(message => ({ message, waiting: conversation.value.waiting.includes(message.id) })));
  const tail = computed(() => conversation.value.tail);
  const list = ref<HTMLElement | null>(null);
  const atBottom = ref(true);
  /** where the list stood at its last scroll, and how high it was */
  let stood = 0;
  let height = 0;
  /** when the height of the list last changed */
  let changed = 0;
  /** when the person last touched the list, and whether they hold it (the scroll bar, a finger) */
  let touched = 0;
  let held = false;
  const loadingOlder = ref(false);
  const loadingNewer = ref(false);
  /** the window let its newest messages go: the end of the chat is pages away */
  const away = computed(() => conversation.value.newer !== null);
  const missed = computed(() => conversation.value.missed);

  const virtualizer = useVirtualizer(computed(() => ({
    count: messages.value.length,
    getScrollElement: () => list.value,
    estimateSize: () => o.guess,
    overscan: 6,
    getItemKey: (i: number) => messages.value[i]?.id ?? i,
    measureElement: (el: Element) => layoutHeight(el),
    observeElementRect: (instance: { scrollElement: HTMLElement | null }, cb: (rect: { width: number; height: number }) => void) => observeLayoutRect(instance.scrollElement, cb),
    // a page before the first layout (and a test without layout) draws a screenful
    initialRect: { width: 800, height: 800 },
  })));
  const rows = computed(() => virtualizer.value.getVirtualItems());
  /** the space of the messages above and below the drawn ones, so the scroll bar is the whole chat */
  const before = computed(() => rows.value[0]?.start ?? 0);
  const after = computed(() => Math.max(0, virtualizer.value.getTotalSize() - (rows.value.at(-1)?.end ?? 0)));
  const measure = (el: unknown): void => {
    if (el instanceof Element) {
      virtualizer.value.measureElement(el);
    }
  };
  /** the steps of each finished turn, by the message its answer became */
  const stepsOf = computed(() => stepsByMessage(conversation.value));
  const byId = computed(() => new Map(conversation.value.messages.map(m => [m.id, m] as const)));

  const remember = (el: HTMLElement): void => {
    stood = el.scrollTop;
    if (height !== el.scrollHeight) {
      height = el.scrollHeight;
      changed = Date.now();
    }
  };

  const stickToEnd = (): void => {
    const el = list.value;
    if (el !== null) {
      el.scrollTop = el.scrollHeight;
      remember(el);
    }
  };

  /** To the end of the chat; again on the next frame, when the messages just drawn are measured. */
  function toBottom(): void {
    stickToEnd();
    requestAnimationFrame(stickToEnd);
  }

  /** Loads the older page and keeps what the person looks at where it was. */
  async function loadOlder(): Promise<void> {
    if (loadingOlder.value || typeof conversation.value.older !== 'number') {
      return;
    }
    loadingOlder.value = true;
    await keepingPlace(() => o.session.older(o.chat()));
    loadingOlder.value = false;
  }

  /**
   * Runs a load that adds messages at one end and may take them from the other, and puts the message the person
   * looked at where it was: the heights above and below it both change, so the place is counted from the message.
   */
  async function keepingPlace(load: () => Promise<void>): Promise<void> {
    const el = list.value;
    const top = el?.scrollTop ?? 0;
    const first = rows.value.find(r => r.end > top) ?? rows.value[0];
    const id = first === undefined ? undefined : messages.value[first.index]?.id;
    const shift = first === undefined ? 0 : top - first.start;
    await load();
    await nextTick();
    const at = id === undefined ? -1 : messages.value.findIndex(m => m.id === id);
    const start = at === -1 ? undefined : virtualizer.value.getOffsetForIndex(at, 'start')?.[0];
    if (el !== null && start !== undefined) {
      el.scrollTop = start + shift;
      remember(el);
    }
  }

  /** Loads the page after the window; at the end of the history the chat lives again. */
  async function loadNewer(): Promise<void> {
    if (loadingNewer.value || !away.value) {
      return;
    }
    loadingNewer.value = true;
    await keepingPlace(() => o.session.newer(o.chat()));
    loadingNewer.value = false;
  }

  /** To the newest messages from anywhere in the history. */
  async function toLatest(): Promise<void> {
    if (away.value) {
      await o.session.latest(o.chat());
      await nextTick();
    }
    atBottom.value = true;
    toBottom();
  }

  async function onScroll(): Promise<void> {
    const el = list.value;
    if (el === null) {
      return;
    }
    const toEnd = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Messages drawn for the first time turn out higher than guessed, and an answer being written gives way to its
    // message: the place and the end both move without anyone. So the end is left by the person alone, or by a move up
    // of a list that stands still (a search in the page) — while messages are measured the height may go and come back; and who came down to where the end was is at the end.
    // ref: references/hermes-agent/apps/desktop/src/components/assistant-ui/thread/list.tsx@e96221fa:L1221-L1246
    //      (onWheel, onScroll) — the wheel and the pointer tell the person from the layout
    const person = held || Date.now() - touched < TOUCH;
    const left = el.scrollTop < stood && (person || (el.scrollHeight === height && Date.now() - changed > STILL));
    const reached = toEnd < STICK || (person && el.scrollTop > stood && el.scrollTop + el.clientHeight >= height - STICK);
    remember(el);
    // the bottom of a window that is away from the end is not the end of the chat
    atBottom.value = !away.value && (reached || (atBottom.value && !left));
    if (atBottom.value && toEnd >= STICK) {
      stickToEnd();
      return;
    }
    if (el.scrollTop <= STICK) {
      await loadOlder();
    } else if (away.value && toEnd <= STICK) {
      await loadNewer();
    }
  }

  /** Shows a message; one outside the window is asked from the server, and the window moves to it. */
  async function scrollTo(id: string): Promise<void> {
    if (apart.value.has(id)) {
      toBottom();
      return;
    }
    let at = messages.value.findIndex(m => m.id === id);
    if (at === -1 && await o.session.around(o.chat(), id)) {
      atBottom.value = false;
      await nextTick();
      at = messages.value.findIndex(m => m.id === id);
    }
    if (at !== -1) {
      atBottom.value = false;
      virtualizer.value.scrollToIndex(at, { align: 'center' });
    }
  }

  watch(o.chat, async () => {
    atBottom.value = true;
    await nextTick();
    toBottom();
  });
  watch(() => [messages.value.at(-1)?.id, draft.value?.text.length, tail.value.at(-1)?.id, tail.value.at(-1)?.state, under.value.length, sends.value.length], async () => {
    if (atBottom.value) {
      await nextTick();
      toBottom();
    }
  });
  // what the person sends is seen by them, wherever in the chat they were
  watch(() => sends.value.length, (now, before) => {
    if (now > before) {
      void toLatest();
    }
  });
  // the heights of messages are known only once drawn: a chat at its end stays at its end while they are measured
  watch(() => virtualizer.value.getTotalSize(), () => {
    changed = Date.now();
    if (atBottom.value) {
      stickToEnd();
    }
  }, { flush: 'post' });
  onMounted(toBottom);

  const touch = (): void => { touched = Date.now(); };
  const hold = (): void => { held = true; touch(); };
  const release = (): void => {
    if (held) {
      held = false;
      touch();
    }
  };
  watch(list, (el, _, over) => {
    if (el === null) {
      return;
    }
    const stop = new AbortController();
    const how = { passive: true, signal: stop.signal };
    el.addEventListener('wheel', touch, how);
    el.addEventListener('touchmove', touch, how);
    el.addEventListener('keydown', touch, how);
    el.addEventListener('pointerdown', hold, how);
    window.addEventListener('pointerup', release, how);
    window.addEventListener('pointercancel', release, how);
    over(() => stop.abort());
  }, { immediate: true });

  return { agent, conversation, draft, tail, under, sends, messages, list, atBottom, loadingOlder, loadingNewer, away, missed, rows, before, after, measure, stepsOf, byId, loadOlder, loadNewer, toLatest, onScroll, scrollTo, toBottom };
}

/** The commands of the member after "/" in an input: those that start with what is typed, up to `max`. */
export function useCommands(session: Session, text: Ref<string>, max = 8) {
  const commands = ref<Command[]>([]);
  const chosen = ref(0);
  const suggestions = computed(() => {
    const v = text.value;
    if (!v.startsWith('/') || /\s/.test(v)) {
      return [];
    }
    return commands.value.filter(c => c.name.startsWith(v.toLowerCase())).slice(0, max);
  });
  watch(() => text.value.startsWith('/'), async (slash) => {
    if (slash && commands.value.length === 0) {
      commands.value = await session.commands();
    }
  });
  watch(suggestions, () => { chosen.value = 0; });
  const choose = (c: Command): void => {
    text.value = c.name + ' ';
  };
  /** Moves the choice (ArrowUp, ArrowDown) or takes it (Tab); true — the key was the suggestions'. */
  function key(e: KeyboardEvent): boolean {
    const list = suggestions.value;
    if (list.length === 0) {
      return false;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      chosen.value = (chosen.value + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
      return true;
    }
    if (e.key === 'Tab') {
      choose(list[chosen.value]!);
      return true;
    }
    return false;
  }
  /** Enter with a suggestion not yet taken takes it; true — it did. */
  function enter(): boolean {
    const list = suggestions.value;
    if (list.length > 0 && list[chosen.value]!.name !== text.value.trim()) {
      choose(list[chosen.value]!);
      return true;
    }
    return false;
  }
  return { suggestions, chosen, choose, key, enter };
}

/** What the header of a chat shows (`chat.info`), read again when a turn ends, when the link is back and on `reload`. */
/** ms between readings of the tokens of a turn */
const TURN_EVERY = 5000;

export function useChatInfo(session: Session, chat: () => string, status: () => string) {
  const info = ref<ChatInfo | null>(null);
  /** `fresh` — something changed: the header kept a moment ago is not enough */
  async function load(fresh = true): Promise<void> {
    const at = chat();
    if (fresh) {
      session.forgetInfo(at);
    }
    const got = await session.chatInfo(at);
    if (at === chat()) {
      info.value = got;
    }
  }
  // a string, so a new state of the agent with the same chat and link reads nothing again
  watch(() => `${chat()}\n${session.agent.value.connection === 'online' ? 1 : 0}`, () => {
    info.value = null;
    // opening a chat again a moment later takes the header read then
    void load(false);
  }, { immediate: true });
  watch(status, (now, before) => {
    if (before === 'working' && now !== 'working') {
      void load();
    }
  });
  // the tokens of the turn that goes on, for who sees the spend
  const timer = setInterval(() => {
    if (status() === 'working' && info.value?.turn !== undefined && session.agent.value.connection === 'online') {
      void load();
    }
  }, TURN_EVERY);
  onBeforeUnmount(() => clearInterval(timer));
  // spec: brief/client-app.md#сведения-для-шапки-чата (main repository) — a choice changed anywhere is shown at once
  watch(() => own(session.agent.value.choices, chat()) ?? 0, (now, before) => {
    if (now !== before) {
      void load();
    }
  });
  // a private chat made shared: it has no context of its own any more
  watch(() => own(session.agent.value.chats, chat())?.kind, (now, before) => {
    if (now !== undefined && before !== undefined) {
      void load();
    }
  });
  // `reload` — for who changed what the header shows (the model of the chat)
  return { info, reload: (): void => void load() };
}

/** Whether a message is the member's own: a person's with their number (or, in a private chat, with none). */
export const ownMessage = (m: ChatMessage, me: number | null, group: boolean): boolean =>
  m.author === 'person' && (m.member === null ? !group : m.member === me);
