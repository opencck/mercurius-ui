// The window of the app this page is, among the other windows of the member. A window shows a view (chat or console)
// of a project with tabs of chats; a tab dragged or moved is moved, never copied, while a chat opened in a window is a
// tab of it also when another window shows it (decision of the owner of the agent 2026-12-19). A tab
// dragged to another window is taken there, at the place of the drop; dragged out of every window — a new window opens
// where it was let go (the desktop; the web opens windows only from a menu, a browser blocks one opened by a drag). A
// window whose last tab left closes, the first one stays. The windows are kept on the server, the same on every device
// of the member: the view, the project, the tabs and the place of each.
// The other windows belong to a project: the member keeps the windows of each project, and when the first window
// switches the project the windows of the one before close (kept) and those of the new one open at their places. A
// window other than the first closed by the person goes with its tabs; the first one closes the app.
// The windows of one device speak over a BroadcastChannel: who takes a tab, who holds a chat. A window that does not
// answer is not open here (another device, or closed): its record is changed for it.
// spec: brief/client-app.md#окна-приложения (main repository)
// ref: references/hermes-agent/apps/desktop/electron/main.ts@e96221fa:L11948-L12080 (sessionWindows) — one window per
//      chat, opening it again brings it forward; here a window holds several tabs and they move between windows
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { MAIN_WINDOW, MAX_PANE, validWindowId, type AppWindowRecord, type WindowPlace, type WindowView } from '../protocol/windows.js';
import { defaultStorage, type SettingsStorage } from '../settings/index.js';
import { createPlace, type PlaceStore } from './place.js';
import type { Session } from './session.js';
import { chatGone } from '../state/index.js';

export type Point = { x: number; y: number };

/** What the carrier does with windows: the desktop has windows of the system, the web — windows of the browser. */
export interface WindowHost {
  /** this window */
  readonly id: string;
  /** the carrier knows the screens and places windows on them (the desktop) */
  readonly places: boolean;
  /** a tab dragged out of every window opens a new one (the desktop) */
  readonly dragOut: boolean;
  /** Opens a window of the app or brings it forward: at a point of the desktop, else at its place. */
  open: (id: string, at: Point | null, place: WindowPlace | null) => void;
  /** Brings a window of the app forward. */
  focus: (id: string) => void;
  /** This window goes away: its last tab left. */
  close: () => void;
  /** Where the pointer is on the desktop and whether it is over a window of the app; null — not known. */
  pointer: () => Promise<{ at: Point; over: boolean } | null>;
  /** Where this window stands; null — not known. */
  place: () => Promise<WindowPlace | null>;
  /** Puts this window at its place (on its screen, or on the nearest one in the same shares). */
  setPlace: (place: WindowPlace) => void;
  /** This window moved or changed its size. */
  onMoved: (fn: () => void) => () => void;
  /** Closes another window of the app, its record kept (the first window switched the project). */
  closeOther: (id: string) => void;
  /** The person closed another window of the app (the desktop tells the first window). */
  onClosed: (fn: (id: string) => void) => () => void;
}

/** The windows of the web: the first one is the page, another one — the page with `?window=<id>` in a window of its own. */
export function webWindowHost(search: string = typeof location === 'undefined' ? '' : location.search): WindowHost {
  const asked = new URLSearchParams(search).get('window');
  const id = validWindowId(asked) ? asked : MAIN_WINDOW;
  return {
    id,
    places: false,
    dragOut: false,
    open(other) {
      const url = '/?window=' + encodeURIComponent(other);
      window.open(url, 'mercurius-' + other, 'popup,width=1100,height=760');
    },
    focus() {
      // a browser does not bring another window forward from a page; the window itself is asked over the channel
    },
    close() {
      window.close();
    },
    pointer: () => Promise.resolve(null),
    place: () => Promise.resolve(null),
    setPlace() {},
    onMoved: () => () => {},
    // a window of the browser is asked over the channel to close itself
    closeOther() {},
    onClosed: () => () => {},
  };
}

/** The type of a tab dragged between windows: `{chat, from}`. */
export const TAB_TYPE = 'application/x-mercurius-tab';

type Signal =
  | { kind: 'take'; chat: string; from: string; to: string }
  | { kind: 'taken'; chat: string; from: string; to: string }
  /** a window open on this device says so (at its start, then now and then); `gone` — it closes */
  | { kind: 'alive'; from: string }
  | { kind: 'gone'; from: string }
  /** the first window asks a window of another project to close, its record kept */
  | { kind: 'close'; from: string; to: string }
  /** the person closed this window: its record goes */
  | { kind: 'closed'; from: string };

/** The channel between the windows of one device; a test gives its own. */
export interface WindowChannel {
  post(signal: Signal): void;
  listen(fn: (signal: Signal) => void): () => void;
}

export function broadcastChannel(name = 'mercurius.windows'): WindowChannel {
  if (typeof BroadcastChannel === 'undefined') {
    return { post() {}, listen: () => () => {} };
  }
  const channel = new BroadcastChannel(name);
  return {
    post: (signal) => channel.postMessage(signal),
    listen(fn) {
      const on = (e: MessageEvent): void => {
        const s = readSignal(e.data);
        if (s !== null) {
          fn(s);
        }
      };
      channel.addEventListener('message', on);
      return () => channel.removeEventListener('message', on);
    },
  };
}

function readSignal(v: unknown): Signal | null {
  if (typeof v !== 'object' || v === null) {
    return null;
  }
  const s = v as Record<string, unknown>;
  const kind = s.kind;
  if (kind === 'alive' || kind === 'gone' || kind === 'closed') {
    return !validWindowId(s.from) ? null : { kind, from: s.from };
  }
  if (kind === 'close') {
    return validWindowId(s.from) && validWindowId(s.to) ? { kind, from: s.from, to: s.to } : null;
  }
  if ((kind !== 'take' && kind !== 'taken') || typeof s.chat !== 'string' || s.chat === '' || s.chat.length > MAX_PANE
    || !validWindowId(s.from) || !validWindowId(s.to)) {
    return null;
  }
  return { kind, chat: s.chat, from: s.from, to: s.to };
}

export interface AppWindow {
  readonly id: string;
  readonly main: boolean;
  readonly host: WindowHost;
  /** the server keeps windows (`windows` in the features) */
  readonly enabled: ComputedRef<boolean>;
  /** this window as it is kept */
  readonly self: Ref<AppWindowRecord>;
  /** the other windows of the member */
  readonly others: ComputedRef<AppWindowRecord[]>;
  /** the other windows a tab can be moved to now: every one on the desktop (it opens them), the open ones in the web */
  readonly reachable: ComputedRef<AppWindowRecord[]>;
  /** this window knows its record: kept on the server, or none was there for it */
  readonly ready: Ref<boolean>;
  /** what this window shows: its own chat and project */
  readonly place: PlaceStore;
  /** Changes this window; kept on the server shortly after. */
  update(change: Partial<Omit<AppWindowRecord, 'id'>>): void;
  /** Gives a chat of this window to another one; null — a new window, at `at` (a point of the desktop). */
  give(chat: string, to: string | null, at?: Point | null): Promise<void>;
  /** Another window gives a chat to this one: the view shows it (the tab is in `self` already). */
  onTake(fn: (chat: string) => void): () => void;
  /** A chat of this window was taken by another one: the view lets its tab go (`self` has it no more). */
  onTaken(fn: (chat: string) => void): () => void;
  /** The view took a chat dropped from another window. */
  took(chat: string, from: string): void;
  /** A tab of this window is closed: the window goes when it was its last one (not the first window). */
  release(chat: string): void;
  /** A tab starts to be dragged: the data another window reads. `loose` — it is no tab of this window yet (a file of the tree). */
  dragStart(e: DragEvent, chat: string, loose?: boolean): void;
  /** A dragged tab was let go: out of every window — a new window there (the desktop). */
  dragEnd(chat: string): void;
  /** What a drag carries, if it is a tab of another window of the app, or what is dragged here and is no tab yet. */
  dropped(data: DataTransfer | null): { chat: string; from: string } | null;
  /** Whether a drag over this window carries a tab of the app. */
  carriesTab(data: DataTransfer | null): boolean;
  dispose(): void;
}

const SAVE_AFTER = 400;
/** a window open on this device says so this often; one silent three times as long is not open */
const ALIVE_EVERY = 5000;
const ANSWER_WITHIN = 700;
const newId = (): string => 'w-' + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, '').padEnd(4, '0');

/**
 * The window of this page. `view` — the view it starts in when it has no record yet (the first window: the view the
 * device remembers).
 */
export function createAppWindow(options: {
  session: Session;
  host: WindowHost;
  view: WindowView;
  channel?: WindowChannel;
  storage?: SettingsStorage;
}): AppWindow {
  const { session, host } = options;
  const id = host.id;
  const main = id === MAIN_WINDOW;
  const channel = options.channel ?? broadcastChannel();
  const storage = options.storage ?? defaultStorage();
  const enabled = computed(() => session.agent.value.features.includes('windows'));
  const stored = createPlace(storage, id);
  const blank = (): AppWindowRecord => ({ id, view: options.view, project: stored.get().project, chats: [], active: null, place: null });
  const known = session.agent.value.windows.items.find(w => w.id === id);
  const self = ref<AppWindowRecord>(known ?? blank());
  /** this window took its record as kept: until then it is the blank one, made before the windows were read */
  let adopted = known !== undefined;
  const ready = ref(adopted || main);
  /** the windows open on this device, by when they last said so */
  const seen = ref<Record<string, number>>({});
  /** the windows of the project of this window: those of other projects are closed now */
  const reachable = computed(() => others.value.filter(w => w.project === self.value.project
    && (host.places || (seen.value[w.id] ?? 0) > Date.now() - 3 * ALIVE_EVERY)));
  /** this window is closed by the app (another project), not by the person: its record stays */
  let closingByApp = false;
  const others = computed(() => session.agent.value.windows.items.filter(w => w.id !== id));
  const takeFns = new Set<(chat: string) => void>();
  const takenFns = new Set<(chat: string) => void>();
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saving = 0;
  let placed = false;
  let opened = false;
  let swept = false;
  let brought = false;
  /** the project whose windows the first window brought up */
  let shownProject: number | null | undefined;
  let disposed = false;
  const waiting = new Map<string, () => void>();

  function save(): void {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!enabled.value || disposed) {
        return;
      }
      saving += 1;
      void session.putWindow({ ...self.value, chats: [...self.value.chats] }).finally(() => {
        saving -= 1;
      });
    }, SAVE_AFTER);
  }

  function update(change: Partial<Omit<AppWindowRecord, 'id'>>): void {
    const next = { ...self.value, ...change };
    if (!next.chats.includes(next.active ?? '')) {
      next.active = next.chats.at(-1) ?? null;
    }
    if (JSON.stringify(next) === JSON.stringify(self.value)) {
      return;
    }
    self.value = next;
    save();
  }

  /** a view of this window told its project: a record kept by another device does not change it */
  let told = false;
  const place: PlaceStore = {
    get: () => (main ? stored.get() : { ...stored.get(), project: self.value.project }),
    set(p) {
      stored.set(p);
      if (!main) {
        // another window belongs to the project of its record: what its views show does not move it to another one
        return;
      }
      told = true;
      if (p.project !== self.value.project) {
        update({ project: p.project });
      }
    },
  };

  /** The chat leaves this window: the view drops its tab; a window left without tabs goes (not the first one). */
  function leave(chat: string): void {
    if (!self.value.chats.includes(chat)) {
      for (const fn of takenFns) {
        fn(chat);
      }
      return;
    }
    update({ chats: self.value.chats.filter(c => c !== chat) });
    for (const fn of takenFns) {
      fn(chat);
    }
    queueMicrotask(() => {
      if (!main && self.value.chats.length === 0 && !disposed) {
        void session.removeWindow(id).finally(() => host.close());
      }
    });
  }

  function take(chat: string): void {
    update({ chats: self.value.chats.includes(chat) ? self.value.chats : [...self.value.chats, chat], active: chat });
    for (const fn of takeFns) {
      fn(chat);
    }
  }

  /** Waits for an answer of another window; false — none came. */
  function answered(key: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiting.delete(key);
        resolve(false);
      }, ANSWER_WITHIN);
      waiting.set(key, () => {
        clearTimeout(timer);
        waiting.delete(key);
        resolve(true);
      });
    });
  }

  const stop = channel.listen((s) => {
    if (s.kind === 'closed') {
      if (main) {
        void session.removeWindow(s.from);
      }
      return;
    }
    if (s.kind === 'close') {
      if (s.to === id && !main) {
        closingByApp = true;
        host.close();
      }
      return;
    }
    if (s.kind === 'alive' || s.kind === 'gone') {
      if (s.from !== id) {
        const fresh = s.kind === 'alive' && seen.value[s.from] === undefined;
        const next = { ...seen.value };
        if (s.kind === 'alive') {
          next[s.from] = Date.now();
        } else {
          delete next[s.from];
        }
        seen.value = next;
        // a window that just opened learns of this one at once
        if (fresh) {
          channel.post({ kind: 'alive', from: id });
        }
      }
      return;
    }
    if (s.to !== id) {
      return;
    }
    if (s.kind === 'take') {
      take(s.chat);
      host.focus(id);
      channel.post({ kind: 'taken', chat: s.chat, from: s.from, to: id });
    }
    // a taken is listened apart: it is addressed by its `from`
  });
  // a taken is addressed by its `from`: listened apart
  const stopTaken = channel.listen((s) => {
    if (s.kind === 'taken' && s.from === id && s.to !== id) {
      waiting.get('taken:' + s.chat)?.();
      leave(s.chat);
    }
  });

  async function give(chat: string, to: string | null, at: Point | null = null): Promise<void> {
    if (to === id) {
      return;
    }
    if (to === null) {
      const fresh: AppWindowRecord = { id: newId(), view: self.value.view, project: self.value.project, chats: [chat], active: chat, place: null };
      // the window opens right away (a browser opens one only on the click itself) and waits for its record
      host.open(fresh.id, at, null);
      await session.putWindow(fresh);
      leave(chat);
      return;
    }
    const target = others.value.find(w => w.id === to);
    if (target === undefined) {
      return;
    }
    const ok = answered('taken:' + chat);
    channel.post({ kind: 'take', chat, from: id, to });
    if (await ok) {
      host.focus(to);
      return;
    }
    // the window is not open on this device: its record takes the tab, and it opens
    await session.putWindow({ ...target, chats: [...target.chats.filter(c => c !== chat), chat], active: chat });
    leave(chat);
    host.open(to, null, target.place);
  }

  let dragged: { chat: string; loose: boolean } | null = null;
  function dragStart(e: DragEvent, chat: string, loose = false): void {
    dragged = { chat, loose };
    e.dataTransfer?.setData(TAB_TYPE, JSON.stringify({ chat, from: id }));
  }

  function dragEnd(chat: string): void {
    if (dragged?.chat !== chat) {
      return;
    }
    const { loose } = dragged;
    dragged = null;
    if (!host.dragOut || !enabled.value) {
      return;
    }
    const taken = answered('taken:' + chat);
    void (async () => {
      const [wasTaken, pointer] = await Promise.all([taken, host.pointer()]);
      if (!wasTaken && pointer !== null && !pointer.over && (loose || self.value.chats.includes(chat))) {
        await give(chat, null, pointer.at);
      }
    })();
  }

  function carriesTab(data: DataTransfer | null): boolean {
    return data !== null && [...data.types].includes(TAB_TYPE);
  }

  function dropped(data: DataTransfer | null): { chat: string; from: string } | null {
    if (data === null) {
      return null;
    }
    try {
      const v = JSON.parse(data.getData(TAB_TYPE) || 'null') as { chat?: unknown; from?: unknown } | null;
      return v !== null && typeof v.chat === 'string' && v.chat !== '' && v.chat.length <= MAX_PANE && validWindowId(v.from) && (v.from !== id || (dragged?.loose === true && dragged.chat === v.chat))
        ? { chat: v.chat, from: v.from } : null;
    } catch {
      return null;
    }
  }

  function took(chat: string, from: string): void {
    take(chat);
    if (from !== id) {
      channel.post({ kind: 'taken', chat, from, to: id });
    }
  }

  // the windows read again when another window or device changed them; this one adopts its own tabs as kept there,
  // unless it is writing them now
  const stopStale = watch(() => session.agent.value.windows.stale, () => {
    void session.windows();
  });
  const stopItems = watch(() => session.agent.value.windows, (w) => {
    if (!w.loaded) {
      return;
    }
    const kept = w.items.find(o => o.id === id);
    if (kept === undefined) {
      // the first window makes its record; another one waits for the record the window that opened it writes
      if (main) {
        adopted = true;
        ready.value = true;
        if (enabled.value) {
          save();
        }
      }
    } else if (!adopted) {
      adopted = true;
      ready.value = true;
      self.value = told ? { ...kept, project: self.value.project } : kept;
    } else if (saving === 0 && saveTimer === null && JSON.stringify([kept.chats, kept.active]) !== JSON.stringify([self.value.chats, self.value.active])) {
      // Every device of the member keeps its first window as `main`: a record written by another device is not a move.
      // A tab goes only when another window of the member holds it now — moved, never copied.
      const others = new Set(w.items.filter(o => o.id !== id).flatMap(o => o.chats));
      const gone = self.value.chats.filter(c => !kept.chats.includes(c) && others.has(c));
      if (gone.length > 0) {
        update({ chats: self.value.chats.filter(c => !gone.includes(c)) });
        for (const chat of gone) {
          for (const fn of takenFns) {
            fn(chat);
          }
        }
      }
    }
    if (kept?.place !== null && kept?.place !== undefined && !placed && host.places) {
      placed = true;
      host.setPlace(kept.place);
    }
    // a window without tabs has nothing to show: the first window forgets such records once read
    if (main && !swept && enabled.value) {
      swept = true;
      for (const empty of w.items.filter(o => o.id !== id && o.chats.length === 0)) {
        void session.removeWindow(empty.id);
      }
    }
    // the first window brings up the windows of its project when the app starts (the desktop)
    if (main && !opened && adopted) {
      opened = true;
      shownProject = self.value.project;
    }
    if (main && opened && !brought && host.places) {
      brought = true;
      for (const other of w.items.filter(o => o.id !== id && o.project === self.value.project)) {
        host.open(other.id, null, other.place);
      }
    }
  }, { immediate: true });
  // spec: brief/client-app.md#вкладки-удалённых-чатов (main repository) — a chat deleted elsewhere leaves the strip, and a window of
  //       a project that is no more closes. Only by a list read from the agent over this link
  // ref: references/hermes-agent/apps/desktop/src/app/session/hooks/use-session-actions/index.ts@e96221fa:L3149-L3159 — a tile
  //      closes together with its deleted session
  const stopGone = watch([() => session.agent.value.fresh, () => session.agent.value.chats, () => self.value.chats], () => {
    const agent = session.agent.value;
    if (!adopted || !agent.fresh.chats) {
      return;
    }
    for (const chat of self.value.chats.filter(c => chatGone(agent, c))) {
      leave(chat);
    }
  });
  const stopLostProject = watch([() => session.agent.value.fresh, () => session.agent.value.projects], () => {
    const agent = session.agent.value;
    const project = self.value.project;
    if (!main && adopted && agent.fresh.projects && project !== null && !Object.hasOwn(agent.projects, String(project))) {
      void session.removeWindow(id).finally(() => host.close());
    }
  });
  // the first window switched the project: the windows of the one before close, kept; those of the new one open
  const stopProject = watch(() => self.value.project, (project) => {
    if (!main || !opened || project === shownProject) {
      return;
    }
    shownProject = project;
    for (const other of others.value) {
      if (other.project === project) {
        if (host.places) {
          host.open(other.id, null, other.place);
        }
      } else {
        channel.post({ kind: 'close', from: id, to: other.id });
        host.closeOther(other.id);
      }
    }
  });
  // the person closed another window: its tabs go with it
  const stopClosed = host.onClosed((other) => {
    if (main && other !== id) {
      void session.removeWindow(other);
    }
  });
  // a window of the web closed by the person says so as it goes (the desktop tells the first window itself)
  const onHide = (): void => {
    if (!main && !closingByApp && !disposed && !host.places) {
      channel.post({ kind: 'closed', from: id });
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onHide);
  }
  channel.post({ kind: 'alive', from: id });
  const aliveTimer = setInterval(() => channel.post({ kind: 'alive', from: id }), ALIVE_EVERY);
  const stopOnline = watch(() => session.agent.value.connection === 'online' && enabled.value, (on) => {
    if (on && !session.agent.value.windows.loaded) {
      void session.windows();
    }
  }, { immediate: true });
  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  const stopMoved = host.onMoved(() => {
    if (moveTimer !== null) {
      clearTimeout(moveTimer);
    }
    moveTimer = setTimeout(() => {
      moveTimer = null;
      void host.place().then((p) => {
        if (p !== null) {
          update({ place: p });
        }
      });
    }, 800);
  });

  return {
    id,
    main,
    host,
    enabled,
    self,
    others,
    reachable,
    ready,
    place,
    update,
    give,
    onTake(fn) {
      takeFns.add(fn);
      return () => takeFns.delete(fn);
    },
    onTaken(fn) {
      takenFns.add(fn);
      return () => takenFns.delete(fn);
    },
    took,
    release: leave,
    dragStart,
    dragEnd,
    dropped,
    carriesTab,
    dispose() {
      disposed = true;
      clearInterval(aliveTimer);
      stopProject();
      stopClosed();
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', onHide);
      }
      channel.post({ kind: 'gone', from: id });
      stop();
      stopTaken();
      stopStale();
      stopGone();
      stopLostProject();
      stopItems();
      stopOnline();
      stopMoved();
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
      }
      if (moveTimer !== null) {
        clearTimeout(moveTimer);
      }
    },
  };
}
