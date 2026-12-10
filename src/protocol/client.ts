// The client of the protocol of the client app over one connection to one agent: the hello on every link, typed
// methods for each method of AppProtocol::call, the events of the followed chats checked and numbered, the replay of
// what a broken link missed, and sends that keep their clientId until a receipt comes.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#досылка-и-квитанции (main repository)
// ref: references/hermes-agent/apps/shared/src/json-rpc-gateway.ts@e96221f:L558-L586 (fetchReplay), L669-L705
//      (applyReplayEpochs), L724-L742 (dispatchIfNewer), L784-L808 (flushReplayHold) — a watermark per conversation,
//      live frames parked while the replay is asked, both dispatched only past the watermark, a changed epoch or a
//      window the server cannot give is a snapshot; here the replay is asked per followed chat after `app.hello`
import {
  BadAnswer, decodeChat, decodeChats, decodeCommands, decodeDeviceInvite, decodeDevices, decodeHello, decodeLayout, decodeOk,
  decodePage, decodeProjects, decodeReceipt, decodeSettings, decodeSince, decodeStopped, decodeTicket, decodeUpload,
  decodeVersion, type ChatItem, type Command, type Device, type DeviceInvite, type FileTicket, type HistoryPage, type Hello,
  type Layout, type Project, type Receipt, type Setting, type Upload,
} from './api.js';
import { Connection, systemClock, type Clock, type Dial, type State } from './connection.js';
import { decodeEvent, decodeNotice, type ChatEvent, type Notice } from './events.js';
import { isObj, str } from './guard.js';
import { CALL_TIMEOUT, RPC_CLOSED, RPC_NOT_FOUND, RPC_TIMEOUT, RpcClient, RpcError } from './rpc.js';

/** What the person writes: a chat, the text, uploads (`files.upload`) and the message it answers. */
export type Draft = { chat: string; text: string; files?: string[]; replyTo?: string };
/** A draft with its own clientId: sent again after a broken link, it gets the same receipt and makes no second message. */
export type Outgoing = Draft & { clientId: string };

export interface AppClientListener {
  state?(state: State, detail?: string): void;
  /** the server answered the hello on a new link */
  ready?(hello: Hello): void;
  /** an event of a chat, once: `replayed` — it came from `chat.since` after a broken link */
  event?(event: ChatEvent, replayed: boolean): void;
  notice?(notice: Notice): void;
  /** the client cannot tell what the chat missed: load its last page of the history again */
  snapshot?(chat: string): void;
  /** a send got its receipt */
  sent?(outgoing: Outgoing, receipt: Receipt): void;
  /** the server refused a send: it is not sent again */
  refused?(outgoing: Outgoing, error: RpcError): void;
}

export interface AppClientOptions {
  dial: Dial;
  listener: AppClientListener;
  clock?: Clock;
  /** per call; 30 s by default */
  timeout?: number;
  /** a new clientId; crypto.randomUUID by default */
  newId?: () => string;
}

type Watch = { seq: number | null };
type Held = { event: ChatEvent };
type Replay = { held: Held[]; events: ChatEvent[] };
type Waiting = { outgoing: Outgoing; promise: Promise<Receipt>; resolve(r: Receipt): void; reject(e: unknown): void; inFlight: boolean };

const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export class AppClient {
  private readonly connection: Connection;
  private rpc: RpcClient;
  private readonly clock: Clock;
  private readonly timeout: number;
  private readonly newId: () => string;
  private current: State = 'idle';
  private helloInfo: Hello | null = null;
  private epochSeen: string | null = null;
  private link = 0;
  /** the link whose hello was answered */
  private readyLink = -1;
  private everReady = false;
  private readonly watched = new Map<string, Watch>();
  /** chats whose replay is being asked on this link: their live events wait */
  private replays = new Map<string, Replay>();
  /** chats whose replay ended on this link, with what it gave, until the first live numbered event of the chat */
  private replayed = new Map<string, ChatEvent[]>();
  /** the seq of the last live numbered event of a chat on this link */
  private liveSeq = new Map<string, number>();
  private readonly outbox = new Map<string, Waiting>();
  private projectsWaiting: { resolve(p: Project[]): void; reject(e: unknown): void; cancel(): void }[] = [];

  constructor(private readonly options: AppClientOptions) {
    this.clock = options.clock ?? systemClock;
    this.timeout = options.timeout ?? CALL_TIMEOUT;
    this.newId = options.newId ?? (() => crypto.randomUUID());
    this.rpc = this.newRpc();
    this.connection = new Connection(options.dial, {
      state: (state, detail) => this.changed(state, detail),
      text: (text) => this.rpc.receive(text),
    }, this.clock);
  }

  get state(): State {
    return this.current;
  }

  get hello(): Hello | null {
    return this.helloInfo;
  }

  start(url: string, key = ''): void {
    this.connection.start(url, key);
  }

  stop(): void {
    this.connection.stop();
  }

  // --- followed chats and their numbers

  /** Follows the events of a chat; `seq` — the last one the caller has (null: it loads a page of the history). */
  follow(chat: string, seq: number | null = null): void {
    const known = this.watched.get(chat);
    this.watched.set(chat, { seq: seq ?? known?.seq ?? null });
  }

  unfollow(chat: string): void {
    this.watched.delete(chat);
  }

  lastSeq(chat: string): number | null {
    return this.watched.get(chat)?.seq ?? null;
  }

  // --- sends

  /** A draft with a clientId of its own; keep it to send the same draft again. */
  prepare(draft: Draft): Outgoing {
    return { ...draft, clientId: this.newId() };
  }

  /**
   * Sends a message and waits for its receipt. A link that breaks before the answer keeps the send: it goes again,
   * with the same clientId, after the next hello, and the server answers with the same receipt. A refusal of the
   * server ends it.
   */
  submit(draft: Draft | Outgoing): Promise<Receipt> {
    const outgoing: Outgoing = 'clientId' in draft && CLIENT_ID.test(draft.clientId) ? draft : this.prepare(draft);
    const known = this.outbox.get(outgoing.clientId);
    if (known !== undefined) {
      this.attempt(known);
      return known.promise;
    }
    let resolve!: (r: Receipt) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<Receipt>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const waiting: Waiting = { outgoing, promise, resolve, reject, inFlight: false };
    this.outbox.set(outgoing.clientId, waiting);
    this.attempt(waiting);
    return promise;
  }

  /** Sends that have no receipt yet, oldest first. */
  pending(): Outgoing[] {
    return [...this.outbox.values()].map(w => w.outgoing);
  }

  /** Gives up a send that has no receipt; its promise is rejected. */
  forget(clientId: string): void {
    const waiting = this.outbox.get(clientId);
    if (waiting !== undefined) {
      this.outbox.delete(clientId);
      waiting.reject(new RpcError(RPC_CLOSED, 'given up'));
    }
  }

  // --- methods of AppProtocol::call

  async chats(archived?: boolean): Promise<ChatItem[]> {
    return this.typed('chats.list', archived === undefined ? {} : { archived }, decodeChats);
  }

  async createChat(kind: 'private' | 'shared', title: string, project: number | null = null): Promise<ChatItem> {
    return this.typed('chats.create', { kind, title, project }, decodeChat);
  }

  async renameChat(chat: string, title: string): Promise<void> {
    await this.ok('chats.rename', { chat, title });
  }

  async archiveChat(chat: string, archived = true): Promise<void> {
    await this.ok('chats.archive', { chat, archived });
  }

  async deleteChat(chat: string): Promise<void> {
    await this.ok('chats.delete', { chat });
    this.watched.delete(chat);
  }

  async inviteToChat(chat: string, member: number): Promise<void> {
    await this.ok('chats.invite', { chat, member });
  }

  async joinChat(chat: string): Promise<void> {
    await this.ok('chats.join', { chat });
  }

  async leaveChat(chat: string): Promise<void> {
    await this.ok('chats.leave', { chat });
  }

  async setMentionOnly(chat: string, on: boolean): Promise<void> {
    await this.ok('chats.mentionOnly', { chat, on });
  }

  /** A page of the history: the newest messages before the row `before`, oldest first; `next` — the older page. */
  async history(chat: string, before: number | null = null, limit?: number): Promise<HistoryPage> {
    return this.typed('chat.history', { chat, before, ...(limit === undefined ? {} : { limit }) }, v => decodePage(v));
  }

  /** Stops the run of a chat; true when something ran. */
  async stopRun(chat: string): Promise<boolean> {
    return this.typed('chat.stop', { chat }, decodeStopped);
  }

  async layout(project: number | null): Promise<Layout> {
    return this.typed('layout.get', { project }, decodeLayout);
  }

  /** Keeps the layout of a project; the new version. */
  async putLayout(project: number | null, layout: Record<string, unknown>): Promise<number> {
    return this.typed('layout.put', { project, layout }, decodeVersion);
  }

  async commands(): Promise<Command[]> {
    return this.typed('commands.list', {}, decodeCommands);
  }

  async devices(): Promise<Device[]> {
    return this.typed('devices.list', {}, decodeDevices);
  }

  async renameDevice(device: number, name: string): Promise<void> {
    await this.ok('devices.rename', { device, name });
  }

  async revokeDevice(device: number): Promise<void> {
    await this.ok('devices.revoke', { device });
  }

  async inviteDevice(): Promise<DeviceInvite> {
    return this.typed('devices.invite', {}, decodeDeviceInvite);
  }

  async settings(): Promise<Setting[]> {
    return this.typed('manage.settings', {}, decodeSettings);
  }

  /** A file to send with a message: its id for `submit` and the path to PUT its bytes to. */
  async upload(chat: string, name: string, size: number, mime?: string): Promise<Upload> {
    return this.typed('files.upload', { chat, name, size, ...(mime === undefined ? {} : { mime }) }, decodeUpload);
  }

  /** The path to GET a file a message of the chat carried. */
  async fileUrl(chat: string, file: string): Promise<FileTicket> {
    return this.typed('files.get', { chat, file }, decodeTicket);
  }

  /** Presses a button of a message of the member's own chat (a card); the answer comes as the event `answer`. */
  async press(messageId: string, data: string): Promise<void> {
    await this.rpc.call('chat.send', { type: 'callback', data, message_id: messageId });
  }

  /** The projects the member sees; they come as a frame of the WebSocket API answering `chat.send`. */
  projects(): Promise<Project[]> {
    return new Promise<Project[]>((resolve, reject) => {
      const entry = { resolve, reject, cancel: () => undefined as void };
      entry.cancel = this.clock.later(this.timeout, () => {
        this.projectsWaiting = this.projectsWaiting.filter(e => e !== entry);
        reject(new RpcError(RPC_TIMEOUT, 'no answer in time'));
      });
      this.projectsWaiting.push(entry);
      this.rpc.call('chat.send', { type: 'projects' }).catch((e: unknown) => {
        this.projectsWaiting = this.projectsWaiting.filter(x => x !== entry);
        entry.cancel();
        reject(e instanceof Error ? e : new RpcError(-32603, String(e)));
      });
    });
  }

  // --- the link

  private newRpc(): RpcClient {
    return new RpcClient({
      send: (text) => this.connection.send(text),
      notify: (method, params) => this.notified(method, params),
      clock: this.clock,
      timeout: this.timeout,
    });
  }

  private changed(state: State, detail?: string): void {
    this.current = state;
    if (state !== 'online') {
      this.rpc.close();
      this.replays = new Map();
      this.replayed = new Map();
      this.liveSeq = new Map();
      for (const w of this.outbox.values()) {
        w.inFlight = false;
      }
    }
    this.options.listener.state?.(state, detail);
    if (state === 'online') {
      this.link++;
      void this.greet(this.link);
    }
  }

  private async greet(link: number): Promise<void> {
    let hello: Hello;
    try {
      hello = await this.typed('app.hello', undefined, decodeHello);
    } catch {
      if (link === this.link && this.current === 'online') {
        // a server that does not answer the hello is not usable on this link
        this.connection.restart();
      }
      return;
    }
    if (link !== this.link) {
      return;
    }
    const newEpoch = this.epochSeen !== null && this.epochSeen !== hello.epoch;
    const reconnect = this.everReady;
    this.helloInfo = hello;
    this.epochSeen = hello.epoch;
    this.everReady = true;
    this.readyLink = link;
    this.options.listener.ready?.(hello);
    for (const [chat, watch] of this.watched) {
      if (newEpoch || (reconnect && watch.seq === null)) {
        // the numbers of another run of the server mean nothing here; a chat without a number cannot be replayed
        watch.seq = null;
        if (reconnect) {
          this.options.listener.snapshot?.(chat);
        }
      } else if (watch.seq !== null) {
        void this.replay(link, chat, watch.seq, hello.epoch);
      }
    }
    for (const waiting of this.outbox.values()) {
      this.attempt(waiting);
    }
  }

  private async replay(link: number, chat: string, seq: number, epoch: string): Promise<void> {
    const replay: Replay = { held: [], events: [] };
    this.replays.set(chat, replay);
    let snapshot = false;
    try {
      const since = await this.typed('chat.since', { chat, seq, epoch }, v => decodeSince(v, chat));
      if (link !== this.link) {
        return;
      }
      if (since.snapshot) {
        snapshot = true;
      } else {
        replay.events = since.events;
      }
    } catch (e) {
      if (link !== this.link || (e instanceof RpcError && e.unanswered)) {
        return; // the link is gone: the next one asks again
      }
      snapshot = true;
      if (e instanceof RpcError && e.code === RPC_NOT_FOUND) {
        this.watched.delete(chat);
      }
    }
    if (this.replays.get(chat) !== replay) {
      return;
    }
    this.replays.delete(chat);
    const watch = this.watched.get(chat);
    if (snapshot) {
      if (watch !== undefined) {
        watch.seq = null;
      }
      this.options.listener.snapshot?.(chat);
    } else {
      for (const event of replay.events) {
        this.dispatch(event, true);
      }
      this.replayed.set(chat, replay.events);
    }
    for (const { event } of replay.held) {
      this.live(event);
    }
  }

  private notified(method: string, params: unknown): void {
    if (method !== 'chat.event') {
      const notice = decodeNotice(method, params);
      if (notice !== null) {
        this.options.listener.notice?.(notice);
      }
      return;
    }
    if (isObj(params) && params.chat === '') {
      this.frameAnswer(params);
      return;
    }
    const event = decodeEvent(params);
    if (event === null) {
      return;
    }
    const replay = this.replays.get(event.chat);
    if (replay !== undefined) {
      replay.held.push({ event });
      return;
    }
    this.live(event);
  }

  /** A live event of this link, past any replay of its chat. */
  private live(event: ChatEvent): void {
    if (event.seq === null) {
      this.dispatch(event, false);
      return;
    }
    const previous = this.liveSeq.get(event.chat) ?? null;
    this.liveSeq.set(event.chat, Math.max(previous ?? 0, event.seq));
    const replayed = this.replayed.get(event.chat);
    let out = event;
    if (replayed !== undefined && event.type === 'stream.delta' && event.seq > (this.watched.get(event.chat)?.seq ?? 0)) {
      out = { ...event, text: stripReplayed(event.text, event.stream, replayed, previous) };
    }
    if (replayed !== undefined && event.seq > (this.watched.get(event.chat)?.seq ?? 0)) {
      // the first live event past the replay: the outbox of the server joined nothing older after it
      this.replayed.delete(event.chat);
    }
    this.dispatch(out, false);
  }

  /** Hands an event over once: a numbered one only past the number of its chat. */
  private dispatch(event: ChatEvent, replayed: boolean): void {
    if (event.seq !== null) {
      const watch = this.watched.get(event.chat);
      if (watch !== undefined) {
        if (watch.seq !== null && event.seq <= watch.seq) {
          return;
        }
        watch.seq = event.seq;
      }
    }
    if (event.type === 'ack' && event.clientId !== null) {
      const waiting = this.outbox.get(event.clientId);
      if (waiting !== undefined && waiting.outgoing.chat === event.chat) {
        this.receipt(waiting, { ack: event.id, duplicate: false });
      }
    }
    this.options.listener.event?.(event, replayed);
  }

  /** A frame of the WebSocket API that answers `chat.send` (the projects, an error). */
  private frameAnswer(params: Record<string, unknown>): void {
    const payload = params.payload;
    if (params.type === 'projects') {
      const projects = decodeProjects(payload);
      const waiting = this.projectsWaiting.shift();
      if (waiting !== undefined) {
        waiting.cancel();
        if (projects === null) {
          waiting.reject(new BadAnswer('projects'));
        } else {
          waiting.resolve(projects);
        }
      }
    } else if (params.type === 'error') {
      const waiting = this.projectsWaiting.shift();
      if (waiting !== undefined) {
        waiting.cancel();
        waiting.reject(new RpcError(-32603, isObj(payload) ? str(payload.message, 500) ?? '' : ''));
      }
    }
  }

  private attempt(waiting: Waiting): void {
    if (waiting.inFlight || this.current !== 'online' || this.readyLink !== this.link) {
      return;
    }
    const { chat, text, files, replyTo, clientId } = waiting.outgoing;
    waiting.inFlight = true;
    const link = this.link;
    this.typed('chat.submit', {
      chat, text, clientId,
      ...(files === undefined || files.length === 0 ? {} : { files: files.map(file => ({ file })) }),
      ...(replyTo === undefined ? {} : { replyTo }),
    }, decodeReceipt).then(
      receipt => this.receipt(waiting, receipt),
      (e: unknown) => {
        if (link === this.link) {
          waiting.inFlight = false;
        }
        if (e instanceof RpcError && e.unanswered) {
          return; // it may or may not have arrived: the next link sends it again with the same clientId
        }
        if (this.outbox.get(clientId) === waiting) {
          this.outbox.delete(clientId);
          this.options.listener.refused?.(waiting.outgoing, e instanceof RpcError ? e : new RpcError(-32603, String(e)));
          waiting.reject(e);
        }
      },
    );
  }

  private receipt(waiting: Waiting, receipt: Receipt): void {
    if (this.outbox.get(waiting.outgoing.clientId) !== waiting) {
      return;
    }
    this.outbox.delete(waiting.outgoing.clientId);
    this.options.listener.sent?.(waiting.outgoing, receipt);
    waiting.resolve(receipt);
  }

  private async ok(method: string, params: Record<string, unknown>): Promise<void> {
    await this.typed(method, params, v => (decodeOk(v) ? true : null));
  }

  private async typed<T>(method: string, params: Record<string, unknown> | undefined, decode: (v: unknown) => T | null): Promise<T> {
    const value = decode(await this.rpc.call(method, params));
    if (value === null) {
      throw new BadAnswer(method);
    }
    return value;
  }
}

/**
 * The text of the first live delta of a stream after a replay, without what the replay already gave. The server joins
 * the deltas of a stream it has not sent yet into one, numbered by the last of them; one that was pending while the
 * replay was answered carries deltas the replay also had. They are the replayed deltas of this stream after the last
 * live event of the chat on this link (`previous`); with no such event, the longest run of them at the end of the
 * replay that the text begins with.
 */
export function stripReplayed(text: string, stream: string, replayed: ChatEvent[], previous: number | null): string {
  const after = replayed.filter(e => e.seq !== null && (previous === null || e.seq > previous));
  const run: string[] = [];
  for (let i = after.length - 1; i >= 0; i--) {
    const e = after[i]!;
    if (e.type !== 'stream.delta' || e.stream !== stream) {
      break;
    }
    run.unshift(e.text);
  }
  if (previous !== null) {
    // every event after the last live one was joined into this delta: all of them, or none if the shapes disagree
    const all = run.join('');
    return run.length === after.length && all !== '' && text.startsWith(all) ? text.slice(all.length) : text;
  }
  for (let k = run.length; k > 0; k--) {
    const head = run.slice(run.length - k).join('');
    if (head !== '' && text.startsWith(head)) {
      return text.slice(head.length);
    }
  }
  return text;
}
