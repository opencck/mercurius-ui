// The client of the protocol of the client app over one connection to one agent: the hello on every link, typed
// methods for each method of AppProtocol::call, the events of the followed chats checked and numbered, the replay of
// what a broken link missed, and sends that keep their clientId until a receipt comes.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#досылка-и-квитанции (main repository)
// ref: references/hermes-agent/apps/shared/src/json-rpc-gateway.ts@e96221f:L558-L586 (fetchReplay), L669-L705
//      (applyReplayEpochs), L724-L742 (dispatchIfNewer), L784-L808 (flushReplayHold) — a watermark per conversation,
//      live frames parked while the replay is asked, both dispatched only past the watermark, a changed epoch or a
//      window the server cannot give is a snapshot; here the replay is asked per followed chat after `app.hello`
import { decodeJobAct, decodeJobContexts, decodeJobRuns, decodeJobs, type JobAction, type JobContext, type JobRow, type JobRunRow } from './jobs.js';
import { decodeBrowserCopy, decodeBrowserFrame, decodeBrowserPath, decodeBrowserShot, decodeBrowserTabAct, decodeBrowserTabs, type BrowserAnswer, type BrowserAt, type BrowserEvent, type BrowserFrame, type BrowserTabAction, type BrowserTabRow } from './browser.js';
import { decodeSubagentAct, decodeSubagents, type SubagentAction, type SubagentRow } from './subagents.js';
import { decodeAccesses, decodeActed, decodeAuthor, decodeBlame, decodeBranches, decodeCommit, decodeCompare, decodeGitDeed, decodeGitDiff, decodeLog, decodeOldFile, decodeRemotes, decodeRepos, decodeStatus, type GitAccesses, type GitActed, type GitAuthor, type GitBlame, type GitBranches, type GitCompare, type GitOp, type GitRemotes, type GitCommit, type GitDeed, type GitDiff, type GitLog, type GitLogWish, type GitOldFile, type GitRepos, type GitStatus } from './git.js';
import { decodeEdited, decodeFolders, decodeFound, decodeSourceFile, decodeSources, goesInOne, partsOf, type SourceEdited, type SourceFile, type SourceFolder, type SourceFound, type SourceRow } from './explorer.js';
import { decodeDisplays, decodeMachines, decodeWatchNext, decodeWatchOpen, type MachineAction, type MachineDisplay, type MachineRow, type WatchNext, type WatchOpen } from './machines.js';
import { decodeDaemonAct, decodeDaemonLog, decodeDaemons, type DaemonAction, type DaemonRow } from './daemons.js';
import {
  BadAnswer, decodeChat, decodeChats, decodeCommands, decodeDeviceInvite, decodeDevices, decodeHello, decodeLayout, decodeOk,
  decodePage, decodeProjects, decodeProjectMade, type ProjectMade, decodeReceipt, decodeWithdrawn, type Withdrawn, decodeSettings, decodeSince, decodeStopped, decodeTicket, decodeUpload, decodeMachineCode, type MachineCode,
  decodeVersion, decodeDeletion, type Deletion, decodeSidebarNodes, type SidebarNodes, type ChatItem, type Command, type Device, type DeviceInvite, type FileTicket, type HistoryPage, type Hello,
  type Layout, type Project, type Receipt, type Setting, type Upload, decodeChatContext, decodeChatContexts, decodeChatEffort, decodeChatInfo, decodeChatSettings, decodeSuggestion, decodeSuggestModels, type ChatSettings, decodeRunSteps, decodeStepDetail, type RunSteps, type StepDetail, type ChatContexts, decodeChatMembers, decodeChatModel, decodeChatModels, decodeProjectFiles,
  decodeProjectInfo, type ChatInfo, type ChatMember, type ChatModels, type ProjectFiles, type ProjectInfo,
} from './api.js';
import { decodeKeptWindow, decodeWindows, MAIN_WINDOW, type AppWindowRecord } from './windows.js';
import { Connection, systemClock, type Clock, type Dial, type State } from './connection.js';
import { decodeEvent, decodeNotice, type ChatEvent, type Notice } from './events.js';
import { decodeManageAgent, decodeManageMcp, decodeManageProject, decodeManageSkills, decodeModelsBoard, decodeProjectPage, decodeSkillPage, projectParam, type AgentSection, type ManageView, type ModelsBoard, type ProjectPage, type SkillPage } from './manage.js';

/** What a management section reads. */
export type ManageRead =
  | { kind: 'project'; project: number }
  /** own — the member's own MCP, for the owner of the agent too (whose MCP without a project are the agent's) */
  | { kind: 'skills' | 'mcp'; project: number | null; own?: boolean }
  | { kind: 'agent'; section: Exclude<AgentSection, 'skills' | 'mcp' | 'settings'>; devices?: boolean };
import { isObj, str } from './guard.js';
import { CALL_TIMEOUT, RPC_CLOSED, RPC_INVALID_PARAMS, RPC_NOT_FOUND, RPC_TIMEOUT, RpcClient, RpcError } from './rpc.js';

/** a change of a file waits for the ones before it, ms */
const EDIT_TIMEOUT = 120_000;

/** What the person writes: a chat, the text, uploads (`files.upload`) and the message it answers. */
/** `quote` — the piece of the replied message the person selected (`replyTo` set); the server keeps it only when it is there */
export type Draft = { chat: string; text: string; files?: string[]; replyTo?: string; quote?: string };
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
  /** the language of the interface, for the words of the sections of management */
  lang?: () => string;
  dial: Dial;
  listener: AppClientListener;
  clock?: Clock;
  /** per call; 30 s by default */
  timeout?: number;
  /** a new clientId; crypto.randomUUID by default */
  newId?: () => string;
}

/** the last seq of a chat and the epoch of the server it belongs to */
type Watch = { seq: number | null; epoch: string | null };
/** a `chat.send` whose answer frame (the projects, an error) comes before its result */
type FrameCall = { kind: 'projects' | 'press'; frame: unknown; error: string | null };
/** how often a link is checked and how long the check waits, seconds: the policy of the device protocol */
export type Liveness = { ping: number; pong: number };
type Held = { event: ChatEvent };
type Replay = { held: Held[]; events: ChatEvent[] };
type Waiting = { outgoing: Outgoing; promise: Promise<Receipt>; resolve(r: Receipt): void; reject(e: unknown): void; inFlight: boolean; /** it went to the agent at least once */ tried: boolean };

const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** a stream of a chat as one key: a chat id has no line break */
const streamKey = (chat: string, stream: string): string => `${chat}\n${stream}`;

/** The text of an answer of speech, bounded. */
const textOf = (v: unknown): string | null => (typeof v === 'object' && v !== null && typeof (v as { text?: unknown }).text === 'string' ? (v as { text: string }).text.slice(0, 8000) : null);

/** Reads whose words the agent gives in the language of the interface. */
const WORDED: ReadonlySet<string> = new Set(['commands.list', 'manage.settings', 'manage.project', 'manage.skills', 'manage.skill', 'manage.mcp', 'manage.agent', 'manage.catalog', 'manage.models']);

export class AppClient {
  private readonly connection: Connection;
  private rpc: RpcClient;
  private readonly clock: Clock;
  private readonly timeout: number;
  private readonly newId: () => string;
  private current: State = 'idle';
  private helloInfo: Hello | null = null;
  /** who waits for the hello of the link that is up: told when it comes or when the link goes */
  private helloWaiters: (() => void)[] = [];
  private link = 0;
  /** the link whose hello was answered */
  private readyLink = -1;
  private everReady = false;
  private readonly watched = new Map<string, Watch>();
  /** chats whose replay is being asked on this link: their live events wait */
  private replays = new Map<string, Replay>();
  /** the deltas the replays of this link gave, by chat and seq: a joined live delta may repeat them */
  private replayed = new Map<string, Map<number, ChatEvent>>();
  /** streams (streamKey) whose draft is left as it is until their end: a joined delta could not be trimmed */
  private readonly frozen = new Set<string>();
  private readonly outbox = new Map<string, Waiting>();
  /** the `chat.send` calls waiting for their result, oldest first */
  private frameCalls: FrameCall[] = [];
  private liveness: Liveness = { ping: 25, pong: 10 };
  private cancelBeat: () => void = () => undefined;

  constructor(private readonly options: AppClientOptions) {
    this.clock = options.clock ?? systemClock;
    this.timeout = options.timeout ?? CALL_TIMEOUT;
    this.newId = options.newId ?? (() => crypto.randomUUID());
    this.rpc = this.newRpc();
    this.connection = new Connection(options.dial, {
      state: (state, detail) => this.changed(state, detail),
      text: (text) => this.rpc.receive(text),
    }, this.clock, false);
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

  /**
   * Follows the events of a chat; `seq` — the last one the caller has, with the epoch of the server it was numbered in
   * (null: it loads a page of the history). A seq without its epoch cannot be replayed: the chat gets a snapshot.
   */
  follow(chat: string, seq: number | null = null, epoch: string | null = null): void {
    const known = this.watched.get(chat);
    this.watched.set(chat, seq === null && known !== undefined ? known : { seq, epoch: seq === null ? null : epoch });
  }

  /** Where the client is in a chat: its last seq and the epoch of it; keep both to follow it again later. */
  position(chat: string): { seq: number | null; epoch: string | null } | null {
    const watch = this.watched.get(chat);
    return watch === undefined ? null : { ...watch };
  }

  /** The policy the handshake named (`Ready.policy`): a quiet link is checked every `ping` s and dropped after `pong` s. */
  usePolicy(policy: Liveness): void {
    this.liveness = { ping: policy.ping, pong: policy.pong };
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
    const waiting: Waiting = { outgoing, promise, resolve, reject, inFlight: false, tried: false };
    this.outbox.set(outgoing.clientId, waiting);
    this.attempt(waiting);
    return promise;
  }

  /** Sends that have no receipt yet, oldest first. */
  pending(): Outgoing[] {
    return [...this.outbox.values()].map(w => w.outgoing);
  }

  /** Whether a send without a receipt never left this device: the agent cannot have it. */
  untried(clientId: string): boolean {
    return this.outbox.get(clientId)?.tried === false;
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

  /** The open nodes of the list of chats (`sidebar` in the features). */
  async sidebarNodes(): Promise<SidebarNodes> {
    return this.typed('sidebar.get', undefined, decodeSidebarNodes);
  }

  /** Keeps the open nodes of the list; the new version. */
  async putSidebarNodes(nodes: Record<string, boolean>): Promise<number> {
    return this.typed('sidebar.put', { nodes }, decodeVersion);
  }

  /** Several chats in one call (`bulk` in the features): up to 50; what went and what was refused. */
  async deleteChats(chats: string[]): Promise<Deletion> {
    const result = await this.typed('chats.delete', { chats }, decodeDeletion);
    for (const chat of result.deleted) {
      this.watched.delete(chat);
    }
    return result;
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

  /** Makes a private chat of a project shared; its history and conversation stay. */
  async shareChat(chat: string): Promise<void> {
    await this.ok('chats.share', { chat });
  }

  async setMentionOnly(chat: string, on: boolean): Promise<void> {
    await this.ok('chats.mentionOnly', { chat, on });
  }

  /** A shared chat in the mirror of its project or apart (`mirror` in the features). */
  async setMirror(chat: string, on: boolean): Promise<void> {
    await this.ok('chats.mirror', { chat, on });
  }

  /** Marks the chat read up to now for this member (all their devices). */
  async readChat(chat: string): Promise<void> {
    await this.ok('chats.read', { chat });
  }

  async pinChat(chat: string, pinned: boolean): Promise<void> {
    await this.ok('chats.pin', { chat, pinned });
  }

  async chatMembers(chat: string): Promise<ChatMember[]> {
    return this.typed('chats.members', { chat }, decodeChatMembers);
  }

  /** What is behind a step of a chat; refused alike when there is none and when it is not this member's to see. */
  async stepDetail(chat: string, step: number, full = false): Promise<StepDetail> {
    return this.typed('chat.step', { chat, step, ...(full ? { full } : {}) }, decodeStepDetail);
  }

  /** The steps of a run, wherever it went; refused alike when there is no such run and when it is not this member's. */
  async runSteps(run: number): Promise<RunSteps> {
    return this.typed('run.steps', { run }, decodeRunSteps);
  }

  async runStep(run: number, step: number): Promise<StepDetail> {
    return this.typed('run.step', { run, step, full: true }, decodeStepDetail);
  }

  async chatInfo(chat: string): Promise<ChatInfo> {
    return this.typed('chat.info', { chat }, decodeChatInfo);
  }

  /** What the settings.json files say for a chat. */
  async chatSettings(chat: string): Promise<ChatSettings> {
    return this.typed('chat.settings', { chat }, decodeChatSettings);
  }

  /** What the member would likely write next in a chat; '' — nothing to suggest. */
  async chatSuggest(chat: string, model: string | null = null): Promise<string> {
    return (await this.typed('chat.suggest', { chat, ...(model === null ? {} : { model }) }, decodeSuggestion)).text;
  }

  /** The models this member can choose for the suggestion. */
  async suggestModels(): Promise<string[]> {
    return this.typed('suggest.models', {}, decodeSuggestModels);
  }

  /** What the model of a chat can be, and what it is now. */
  async chatModels(chat: string): Promise<ChatModels> {
    return this.typed('chat.models', { chat }, decodeChatModels);
  }

  /** Gives the chat a model of a category (text when none is named); null — back to the roles or the list. */
  async setChatModel(chat: string, model: string | null, category?: string): Promise<string | null> {
    return (await this.typed('chat.model', { chat, model, ...(category === undefined ? {} : { category }) }, decodeChatModel)).model;
  }

  /** Gives the chat a thinking effort; null — back to the roles. */
  async setChatEffort(chat: string, effort: string | null): Promise<string | null> {
    return (await this.typed('chat.effort', { chat, effort }, decodeChatEffort)).effort;
  }

  /** The contexts the member may take in a private chat, and the one it works in now. */
  async chatContexts(chat: string): Promise<ChatContexts> {
    return this.typed('chat.contexts', { chat }, decodeChatContexts);
  }

  /** Moves the conversation of a private chat to another context, as /context does. */
  async setChatContext(chat: string, context: string): Promise<string> {
    return (await this.typed('chat.context', { chat, context }, decodeChatContext)).context;
  }

  async project(project: number): Promise<ProjectInfo> {
    return this.typed('projects.get', { project }, decodeProjectInfo);
  }

  /** One level of the folder of a project: `path` relative to it, '' — its root. */
  async projectFiles(project: number, path = ''): Promise<ProjectFiles> {
    return this.typed('projects.files', { project, path }, decodeProjectFiles);
  }

  /** A page of the history: the newest messages before the row `before`, oldest first; `next` — the older page. */
  async history(chat: string, before: number | null = null, limit?: number): Promise<HistoryPage> {
    return this.typed('chat.history', { chat, before, ...(limit === undefined ? {} : { limit }) }, v => decodePage(v));
  }

  /**
   * The page after the row `after`: the oldest messages newer than it, oldest first; `prev` — the newer page.
   * spec: brief/client-app.md#окно-ленты (main repository)
   */
  async historyAfter(chat: string, after: number, limit?: number): Promise<HistoryPage> {
    return this.typed('chat.history', { chat, after, ...(limit === undefined ? {} : { limit }) }, v => decodePage(v));
  }

  /** The page that ends with the message `message`; empty when the chat has no such message. */
  async historyAt(chat: string, message: string, limit?: number): Promise<HistoryPage> {
    return this.typed('chat.history', { chat, at: message, ...(limit === undefined ? {} : { limit }) }, v => decodePage(v));
  }

  /**
   * Takes back the member's own messages the model has not got (`withdraw` in the features). One that is not in the
   * answer is with the agent already. spec: brief/client-app.md#отзыв-сообщения (main repository)
   */
  async withdraw(chat: string, messages: string[]): Promise<Withdrawn[]> {
    return this.typed('chat.withdraw', { chat, messages }, decodeWithdrawn);
  }

  /** Stops the run of a chat; true when something ran. */
  async stopRun(chat: string): Promise<boolean> {
    return this.typed('chat.stop', { chat }, decodeStopped);
  }

  /** The layout of a project in a window of the app (the first one without `window`). */
  async layout(project: number | null, window: string = MAIN_WINDOW): Promise<Layout> {
    return this.typed('layout.get', { project, ...(window === MAIN_WINDOW ? {} : { window }) }, decodeLayout);
  }

  /** Keeps the layout of a project in a window of the app; the new version. */
  async putLayout(project: number | null, layout: Record<string, unknown>, window: string = MAIN_WINDOW): Promise<number> {
    return this.typed('layout.put', { project, layout, ...(window === MAIN_WINDOW ? {} : { window }) }, decodeVersion);
  }

  /** The windows of the app of the member (`windows` in the features). spec: brief/client-app.md#окна-приложения */
  async windows(): Promise<AppWindowRecord[]> {
    return this.typed('windows.list', {}, decodeWindows);
  }

  /** Keeps a window; as the server kept it. */
  async putWindow(window: AppWindowRecord): Promise<AppWindowRecord> {
    return this.typed('windows.put', { window }, decodeKeptWindow);
  }

  /** Forgets a window; the first one stays. */
  async removeWindow(id: string): Promise<boolean> {
    return this.typed('windows.remove', { id }, decodeOk);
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

  /**
   * A code to connect this computer as a machine of the member (the desktop client runs its machine client with it).
   * spec: brief/client-app.md#доступ-агента-к-устройству-из-клиента (main repository)
   */
  async machineCode(os: string, arch: string): Promise<MachineCode> {
    return this.typed('machines.code', { os, arch }, decodeMachineCode);
  }

  async settings(): Promise<Setting[]> {
    return this.typed('manage.settings', {}, decodeSettings);
  }

  /** A skill of the agent (null) or of a project, or a file of it (`manage.skill`, the owner of the agent). */
  async skill(project: number | null, name: string, file: string | null): Promise<SkillPage> {
    return this.typed('manage.skill', { ...projectParam(project), name, ...(file === null ? {} : { file }) }, decodeSkillPage);
  }

  /** Switches a skill (`manage.skill.turn`); in a project a skill of another place — for this project alone. */
  async turnSkill(project: number | null, name: string, on: boolean): Promise<void> {
    await this.typed('manage.skill.turn', { ...projectParam(project), name, on }, v => (isObj(v) ? true : null));
  }

  /** A management section: a project, the skills or MCP of a project (null — of the agent), a section of the agent. */
  async manage(what: ManageRead, words: (key: string) => string): Promise<ManageView> {
    switch (what.kind) {
      case 'project':
        return this.typed('manage.project', { project: what.project }, v => decodeManageProject(v, words));
      case 'skills':
        return this.typed('manage.skills', projectParam(what.project), v => decodeManageSkills(v, words, what.project !== null));
      case 'mcp':
        return this.typed('manage.mcp', what.own === true && what.project === null ? { own: true } : projectParam(what.project), v => decodeManageMcp(v, words));
      case 'agent':
        return this.typed('manage.agent', { section: what.section, ...(what.devices === true ? { devices: true } : {}) }, decodeManageAgent);
    }
  }

  /** The contexts a member sees jobs in. spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) */
  async jobContexts(): Promise<JobContext[]> {
    return this.typed('jobs.contexts', {}, decodeJobContexts);
  }

  /** The jobs of a context, as the server shows them to this member. */
  async jobs(context: string): Promise<{ context: string; items: JobRow[] }> {
    return this.typed('jobs.list', { context }, decodeJobs);
  }

  /** The last runs of a job from its log (`jobs` feature with `runs`). spec: brief/scheduler.md#журнал-запусков-заданий (main repository) */
  async jobRuns(id: number): Promise<JobRunRow[]> {
    return this.typed('jobs.runs', { id }, decodeJobRuns);
  }

  /** An action on a job by the rights of the member; the answer in words. */
  async jobAct(id: number, action: JobAction): Promise<{ ok: boolean; text: string }> {
    return this.typed('job.act', { id, action }, decodeJobAct);
  }

  /** The daemons of a context the member may see. */
  async daemons(context: string): Promise<{ context: string; items: DaemonRow[] }> {
    return this.typed('daemons.list', { context }, decodeDaemons);
  }

  async daemonAct(id: number, action: DaemonAction): Promise<{ ok: boolean; text: string }> {
    return this.typed('daemon.act', { id, action }, decodeDaemonAct);
  }

  async daemonLog(id: number): Promise<string> {
    return this.typed('daemon.log', { id }, decodeDaemonLog);
  }

  /** The tabs of the browser profile of a context. */
  async browserTabs(context: string): Promise<{ context: string; items: BrowserTabRow[]; note: string }> {
    return this.typed('browser.tabs', { context }, decodeBrowserTabs);
  }

  /** How a tab looks now; `small` — for a line of the list. */
  async browserShot(context: string, profile: string, id: string, small: boolean): Promise<{ jpeg: string | null; url: string }> {
    return this.typed('browser.shot', { context, profile, id, small }, decodeBrowserShot);
  }

  async browserTabAct(context: string, id: string, action: BrowserTabAction): Promise<{ ok: boolean; text: string }> {
    return this.typed('browser.tab', { context, id, action }, decodeBrowserTabAct);
  }

  /** The next frame of a tab; the server holds the call up to `wait` seconds. spec: brief/internet.md#управление-вкладкой (main repository) */
  async browserFrame(at: BrowserAt, panel: string, control: boolean, after: number, hash: string, wait: number): Promise<BrowserFrame> {
    return this.typed('browser.frame', { ...at, panel, control, after, hash, wait }, decodeBrowserFrame);
  }

  async browserInput(at: BrowserAt, events: BrowserEvent[]): Promise<{ ok: boolean; text: string }> {
    return this.typed('browser.input', { ...at, events }, decodeBrowserTabAct);
  }

  async browserGo(at: BrowserAt, op: 'back' | 'forward' | 'reload' | 'open', url?: string): Promise<{ ok: boolean; text: string }> {
    return this.typed('browser.go', { ...at, op, ...(url === undefined ? {} : { url }) }, decodeBrowserTabAct);
  }

  async browserWindow(at: BrowserAt, op: 'close' | 'switch', n: number): Promise<{ ok: boolean; text: string }> {
    return this.typed('browser.window', { ...at, op, n }, decodeBrowserTabAct);
  }

  async browserAnswer(at: BrowserAt, ask: string, answer: BrowserAnswer): Promise<{ ok: boolean; text: string }> {
    return this.typed('browser.answer', { ...at, ask, ...answer }, decodeBrowserTabAct);
  }

  async browserCopy(at: BrowserAt, cut: boolean): Promise<{ ok: boolean; text: string; copied: string }> {
    return this.typed('browser.copy', { ...at, cut }, decodeBrowserCopy);
  }

  /** Where the bytes of a file for the page go; `more` — another file follows. */
  async browserUpload(at: BrowserAt, ask: string, name: string, size: number, more: boolean): Promise<string> {
    return this.typed('browser.upload', { ...at, ask, name, size, more }, decodeBrowserPath);
  }

  /** Where a file the page downloaded is read from, once. */
  async browserSaved(at: BrowserAt, guid: string): Promise<string> {
    return this.typed('browser.saved', { ...at, guid }, decodeBrowserPath);
  }

  /** Disconnects a machine for good, forgets a disconnected one, takes its folder from a project or gives it back. */
  async machineAct(context: string, id: number, action: MachineAction): Promise<{ ok: true }> {
    return this.typed('machine.act', { context, id, action }, v => (isObj(v) && v.ok === true ? { ok: true as const } : null));
  }

  // the live screen and sound of a machine (spec: brief/connections.md#живой-экран-и-звук)
  async machineDisplays(context: string, id: number): Promise<{ displays: MachineDisplay[] }> {
    return this.typed('machine.displays', { context, id }, decodeDisplays);
  }

  async machineWatchOpen(context: string, id: number, kind: 'screen' | 'audio', target: string): Promise<WatchOpen> {
    return this.typed('machine.watch.open', { context, id, kind, target }, decodeWatchOpen);
  }

  /** Waits up to ten seconds for a picture after `after`, or for more sound. */
  async machineWatchNext(watch: string, after: number): Promise<WatchNext> {
    return this.typed('machine.watch.next', { watch, after }, decodeWatchNext);
  }

  async machineWatchClose(watch: string): Promise<{ ok: true }> {
    return this.typed('machine.watch.close', { watch }, v => (isObj(v) && v.ok === true ? { ok: true as const } : null));
  }

  async machineWatcherForget(id: number, member: number, kind: 'screen' | 'audio'): Promise<{ ok: true }> {
    return this.typed('machine.watcher.forget', { id, member, kind }, v => (isObj(v) && v.ok === true ? { ok: true as const } : null));
  }

  /** The sources of files of a context (spec: brief/client-app.md#протокол-обозревателя, main repository). */
  async explorerSources(context: string): Promise<SourceRow[]> {
    return this.typed('explorer.sources', { context }, decodeSources);
  }

  /** Folders of a source, one level each; up to 16 at once. */
  async explorerList(source: string, paths: string[]): Promise<SourceFolder[]> {
    return this.typed('explorer.list', { source, paths }, decodeFolders);
  }

  /** What a file of a source is, with a ticket for its content; `consent` — the member agreed to see a place of secrets. */
  async explorerRead(source: string, path: string, consent = false): Promise<SourceFile> {
    return this.typed('explorer.read', { source, path, ...(consent ? { consent: true } : {}) }, decodeSourceFile);
  }

  async explorerFind(source: string, query: string): Promise<SourceFound> {
    return this.typed('explorer.find', { source, query }, decodeFound);
  }

  /** Writes a text over the one whose SHA-256 is given (`explorer.edit` in the features); '' — a new file. */
  async explorerWrite(source: string, path: string, text: string, sha256: string, consent = false): Promise<SourceEdited> {
    if (!goesInOne(text)) {
      const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      for (const [n, part] of partsOf(text).entries()) {
        await this.typed('explorer.part', { id, n, text: part }, () => ({}), EDIT_TIMEOUT);
      }
      return this.typed('explorer.write', { source, path, parts: id, sha256, ...(consent ? { consent: true } : {}) }, decodeEdited, EDIT_TIMEOUT);
    }
    return this.typed('explorer.write', { source, path, text, sha256, ...(consent ? { consent: true } : {}) }, decodeEdited, EDIT_TIMEOUT);
  }

  async explorerMake(source: string, path: string, kind: 'file' | 'folder', consent = false): Promise<SourceEdited> {
    return this.typed('explorer.make', { source, path, kind, ...(consent ? { consent: true } : {}) }, decodeEdited, EDIT_TIMEOUT);
  }

  async explorerMove(source: string, path: string, to: string, consent = false): Promise<SourceEdited> {
    return this.typed('explorer.move', { source, path, to, ...(consent ? { consent: true } : {}) }, decodeEdited, EDIT_TIMEOUT);
  }

  /** Deletes what the person was asked about; `forever` — they know that nothing keeps it. */
  async explorerDrop(source: string, path: string, forever = false): Promise<SourceEdited> {
    return this.typed('explorer.drop', { source, path, agreed: true, ...(forever ? { forever: true } : {}) }, decodeEdited, EDIT_TIMEOUT);
  }

  /** The folders of a machine on the screen: it tells of changes in them for as many seconds; 0 — there is no need or no way. */
  async explorerWatch(source: string, paths: string[]): Promise<number> {
    return this.typed('explorer.watch', { source, paths }, v => (isObj(v) && typeof v.for === 'number' ? v.for : null));
  }

  /** The repositories of a source (`explorer.git` in the features). */
  async gitRepos(source: string): Promise<GitRepos> {
    return this.typed('git.repos', { source }, decodeRepos);
  }

  async gitStatus(source: string, repo: string): Promise<GitStatus> {
    return this.typed('git.status', { source, repo }, decodeStatus);
  }

  /**
   * The changes of one file; `base` — `head`, `index`, `staged`, the number of a snapshot, a hash (the file of now against
   * that commit) or `parent` (what the commit `revision` changed); `from` — the name the file had on the old side.
   */
  async gitDiff(source: string, repo: string, path: string, base: string, consent = false, o: { revision?: string; from?: string } = {}): Promise<GitDiff> {
    return this.typed('git.diff', { source, repo, path, base, ...o, ...(consent ? { consent: true } : {}) }, decodeGitDiff);
  }

  /** A page of commits (`explorer.history` in the features). */
  async gitLog(source: string, repo: string, o: GitLogWish): Promise<GitLog> {
    return this.typed('git.log', { source, repo, skip: o.skip, by: o.by, ...(o.path === '' ? {} : { path: o.path }), ...(o.from === '' ? {} : { from: o.from }), ...(o.query === '' ? {} : { query: o.query }), ...(o.all === true ? { all: true } : {}), ...(o.without === undefined ? {} : { without: o.without }) }, decodeLog);
  }

  /** The branches and tags, the latest first (`explorer.branches` in the features, `branches` of the repositories). */
  async gitBranches(source: string, repo: string): Promise<GitBranches> {
    return this.typed('git.branches', { source, repo }, decodeBranches);
  }

  /** What `to` got since it went its own way from `from`: both are whole hashes. */
  async gitCompare(source: string, repo: string, from: string, to: string): Promise<GitCompare> {
    return this.typed('git.compare', { source, repo, from, to }, decodeCompare);
  }

  /** Who wrote each line of a file as it lies there. */
  async gitBlame(source: string, repo: string, path: string, consent = false): Promise<GitBlame> {
    return this.typed('git.blame', { source, repo, path, ...(consent ? { consent: true } : {}) }, decodeBlame);
  }

  async gitCommit(source: string, repo: string, revision: string): Promise<GitCommit> {
    return this.typed('git.commit', { source, repo, revision }, decodeCommit);
  }

  /** A file as it was in a commit. */
  async gitFile(source: string, repo: string, path: string, revision: string, consent = false): Promise<GitOldFile> {
    return this.typed('git.file', { source, repo, path, revision, ...(consent ? { consent: true } : {}) }, decodeOldFile);
  }

  async gitCreate(source: string): Promise<GitDeed> {
    return this.typed('git.create', { source }, decodeGitDeed);
  }

  /** Takes away the repository the agent made; `asks` — it holds something, and `agreed` is needed. */
  async gitDrop(source: string, agreed = false): Promise<GitDeed> {
    return this.typed('git.drop', { source, ...(agreed ? { agreed: true } : {}) }, decodeGitDeed);
  }

  /** What a person does to a repository (`explorer.act` in the features); one that goes to the network takes minutes. */
  async gitAct(source: string, repo: string, op: GitOp, fields: Record<string, unknown> = {}): Promise<GitActed> {
    return this.typed('git.act', { ...fields, source, repo, op }, decodeActed, op === 'fetch' || op === 'pull' || op === 'push' ? 180_000 : 120_000);
  }

  async gitRemotes(source: string, repo: string): Promise<GitRemotes> {
    return this.typed('git.act', { source, repo, op: 'remotes' }, decodeRemotes);
  }

  /** The names of what the member may get into remote repositories by. */
  async gitAccesses(source: string): Promise<GitAccesses> {
    return this.typed('git.act', { source, op: 'accesses' }, decodeAccesses);
  }

  /** By what the member gets into the address; an empty name — by nothing. */
  async gitAccess(source: string, url: string, kind: 'secret' | 'key', name: string, user: string): Promise<GitActed> {
    return this.typed('git.act', { source, op: 'access', url, kind, name, user }, decodeActed);
  }

  /** Whose name stands in the commits of the member; with `set` — writes it. */
  async gitAuthor(set?: GitAuthor): Promise<GitAuthor> {
    return this.typed('git.author', { ...set }, decodeAuthor);
  }

  /** The machines of a context: on the line or not, what they share, their skills given and waiting. */
  async machines(context: string): Promise<{ context: string; items: MachineRow[] }> {
    return this.typed('machines.list', { context }, decodeMachines);
  }

  /** The subagents of a context: the background delegations of its conversations and their parts. */
  async subagents(context: string): Promise<{ context: string; items: SubagentRow[] }> {
    return this.typed('subagents.list', { context }, decodeSubagents);
  }

  async subagentAct(id: number, action: SubagentAction, position = 0, text = ''): Promise<{ ok: boolean; text: string }> {
    return this.typed('subagent.act', { id, action, position, text }, decodeSubagentAct);
  }

  /** The settings of a project as data, for its form. */
  async projectPage(project: number): Promise<ProjectPage> {
    return this.typed('manage.project', { project }, decodeProjectPage);
  }

  /**
   * One change of a project (`project.edit`): its answer in words, `ok` false when it was refused by the checks.
   *
   * spec: brief/client-app.md#параметры-проекта-в-управлении (main repository)
   */
  async projectEdit(project: number, action: string, args: Record<string, string | number>): Promise<{ ok: boolean; text: string }> {
    return this.typed('project.edit', { project, action, ...args }, v => (isObj(v) && typeof v.ok === 'boolean' && typeof v.text === 'string' ? { ok: v.ok, text: v.text.slice(0, 2000) } : null));
  }

  /** spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository) */
  async projectCreate(name: string): Promise<ProjectMade> {
    return this.typed('projects.create', { name }, decodeProjectMade);
  }

  /** `name` — what the person saw in the question: a project renamed meanwhile is not deleted. */
  async projectDelete(project: number, name: string): Promise<ProjectMade> {
    return this.typed('projects.delete', { project, name }, decodeProjectMade);
  }

  /** A file to send with a message: its id for `submit` and the path to PUT its bytes to. */
  /** A place for the bytes of a file; `voice` — a voice recorded here (the agent hears it as the member's words). */
  async upload(chat: string, name: string, size: number, mime?: string, voice?: { duration: number }, dictation = false, duration?: number): Promise<Upload> {
    const length = voice?.duration ?? duration;
    return this.typed('files.upload', {
      chat, name, size, ...(mime === undefined ? {} : { mime }),
      ...(voice === undefined ? {} : { voice: true }),
      ...(length === undefined ? {} : { duration: Math.min(600, Math.max(1, Math.round(length))) }),
      ...(dictation ? { dictation: true } : {}),
    }, decodeUpload);
  }

  /** The models of speech the member may dictate with (`dictation.models` in the features), as the server sends them. */
  /** The model a live conversation is recognised with: a stream of the server (`conversation.model`). */
  async conversationModel(): Promise<string | null> {
    return this.typed('conversation.model', {}, (v) => {
      const model = (v as { model?: unknown } | null)?.model;
      if (model === null) {
        return { id: null };
      }
      const id = (model as { id?: unknown } | undefined)?.id;
      return typeof id === 'string' && /^[A-Za-z0-9._:/@+-]{1,200}$/.test(id) ? { id } : null;
    }).then(r => r.id);
  }

  /** The models the answers of a live conversation can be said with (`speech.voices`). */
  async speechVoices(): Promise<unknown> {
    return this.typed('speech.voices', {}, v => (typeof v === 'object' && v !== null ? v : null));
  }

  async speechModels(): Promise<unknown> {
    return this.typed('speech.models', {}, v => (typeof v === 'object' && v !== null ? v : null));
  }

  /** The text of a dictation uploaded with `dictation` (`dictation` in the features); `model` — one of speech.models. */
  async speechText(file: string, model?: string): Promise<string> {
    return this.typed('speech.text', { file, ...(model === undefined ? {} : { model }) }, v => (typeof v === 'object' && v !== null && typeof (v as { text?: unknown }).text === 'string' ? (v as { text: string }).text.slice(0, 8000) : null));
  }

  /** Opens a stream of a dictation (`dictation.stream` in the features, or a model of speech.models that streams). */
  async speechStreamOpen(model?: string): Promise<string> {
    return this.typed('speech.stream.open', model === undefined ? {} : { model }, v => (typeof v === 'object' && v !== null && typeof (v as { stream?: unknown }).stream === 'string' ? (v as { stream: string }).stream.slice(0, 64) : null));
  }

  /** A piece of the sound of the stream, base64 of 16 kHz mono PCM: the text heard so far. */
  async speechStreamAudio(stream: string, pcm: string): Promise<string> {
    return this.typed('speech.stream.audio', { stream, pcm }, textOf);
  }

  /** Ends the sound of the stream: the whole text. */
  async speechStreamClose(stream: string): Promise<string> {
    return this.typed('speech.stream.close', { stream }, textOf);
  }

  async speechStreamCancel(stream: string): Promise<void> {
    await this.typed('speech.stream.cancel', { stream }, () => true);
  }

  /** The models of the agent for the section «Модели» (`manage.models`, the owner of the agent). */
  async manageModels(): Promise<ModelsBoard> {
    return this.typed('manage.models', {}, decodeModelsBoard);
  }

  /** The models of the catalog that fit a category, for adding one to its list (the owner of the agent). */
  async manageCatalog(category: string, query: string): Promise<{ id: string; detail: string }[]> {
    return this.typed('manage.catalog', { category, query }, (v) => {
      const items = (v as { items?: unknown } | null)?.items;
      if (!Array.isArray(items)) {
        return null;
      }
      return items.flatMap((i: unknown) => {
        const o = i as { id?: unknown; detail?: unknown } | null;
        return typeof o?.id === 'string' && /^[A-Za-z0-9._:/@+-]{1,200}$/.test(o.id) ? [{ id: o.id, detail: typeof o.detail === 'string' ? o.detail.slice(0, 100) : '' }] : [];
      }).slice(0, 40);
    });
  }

  /** Starts a live conversation in a chat (`conversation` in the features): its id; `speakers` false — no voices. */
  async conversationOpen(chat: string, speakers?: boolean): Promise<string> {
    return this.typed('conversation.open', { chat, ...(speakers === undefined ? {} : { speakers }) }, v => (typeof v === 'object' && v !== null && typeof (v as { conversation?: unknown }).conversation === 'string' ? (v as { conversation: string }).conversation.slice(0, 64) : null));
  }

  /** A piece of the sound of the conversation: the utterance heard so far, and whether the conversation goes on. */
  async conversationAudio(conversation: string, pcm: string): Promise<{ text: string; open: boolean }> {
    return this.typed('conversation.audio', { conversation, pcm }, (v) => {
      const text = textOf(v);
      return text === null ? null : { text, open: (v as { open?: unknown }).open !== false };
    });
  }

  async conversationClose(conversation: string): Promise<void> {
    await this.typed('conversation.close', { conversation }, () => true);
  }

  /** An answer of the agent said aloud (`conversation.voice`): the sound and its type. */
  async conversationSpeak(conversation: string, text: string, model?: string): Promise<{ audio: string; type: string }> {
    return this.typed('conversation.speak', { conversation, text, ...(model === undefined ? {} : { model }) }, (v) => {
      const o = v as { audio?: unknown; type?: unknown } | null;
      return typeof o?.audio === 'string' && typeof o.type === 'string' && /^audio\/[\w.+-]{1,40}$/.test(o.type) ? { audio: o.audio, type: o.type } : null;
    });
  }

  /** The path to GET a file a message of the chat carried. */
  async fileUrl(chat: string, file: string, stream = false): Promise<FileTicket> {
    return this.typed('files.get', { chat, file, ...(stream ? { stream: true } : {}) }, decodeTicket);
  }

  /** Presses a button of a message of a chat the member reads alone (a card that came next to its turn). */
  async chatPress(chat: string, message: string, data: string): Promise<void> {
    await this.ok('chat.press', { chat, message, data });
  }

  /** Presses a button of a message of the member's own chat (a card); the answer comes as the event `answer`. */
  async press(messageId: string, data: string): Promise<void> {
    const call = await this.frameCall('press', { type: 'callback', data, message_id: messageId });
    if (call.error !== null) {
      throw new RpcError(RPC_INVALID_PARAMS, call.error);
    }
  }

  /**
   * The projects the member sees: by `projects.list` when the server offers it (after the hello a frame of the
   * WebSocket API reaches the device as an event, not as a frame); an older server answers a frame of the WebSocket API
   * before the result of `chat.send`.
   */
  async projects(): Promise<Project[]> {
    // the link says it is up before the hello of the server comes: what the server offers is known only after it
    if (this.current === 'online' && this.readyLink !== this.link) {
      await new Promise<void>((resolve) => {
        this.helloWaiters.push(resolve);
      });
    }
    if (this.hello?.features.includes('project') === true) {
      return this.typed('projects.list', {}, decodeProjects);
    }
    const call = await this.frameCall('projects', { type: 'projects' });
    if (call.error !== null) {
      throw new RpcError(RPC_INVALID_PARAMS, call.error);
    }
    const projects = decodeProjects(call.frame);
    if (projects === null) {
      throw new BadAnswer('projects');
    }
    return projects;
  }

  /**
   * A frame of the WebSocket API through `chat.send`. The server answers it with a frame (the projects, an error) and
   * only then with the result, on the same link and in order: a frame belongs to the oldest call still waiting.
   */
  private async frameCall(kind: FrameCall['kind'], params: Record<string, unknown>): Promise<FrameCall> {
    const call: FrameCall = { kind, frame: undefined, error: null };
    this.frameCalls.push(call);
    try {
      await this.rpc.call('chat.send', params);
    } finally {
      this.frameCalls = this.frameCalls.filter(c => c !== call);
    }
    return call;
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
      this.frameCalls = [];
      this.cancelBeat();
      for (const w of this.outbox.values()) {
        w.inFlight = false;
      }
    }
    this.options.listener.state?.(state, detail);
    if (state !== 'online') {
      this.wake();
    }
    if (state === 'online') {
      this.link++;
      void this.greet(this.link);
    }
  }

  /**
   * Asks the hello again on the link that is up: what the server offers may have changed since (a service of the agent
   * came up or fell); null — offline, or the link changed meanwhile.
   */
  async refreshHello(): Promise<Hello | null> {
    if (this.current !== 'online' || this.helloInfo === null) {
      return null;
    }
    const link = this.link;
    const hello = await this.typed('app.hello', undefined, decodeHello);
    if (link !== this.link) {
      return null;
    }
    this.helloInfo = hello;
    return hello;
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
    const reconnect = this.everReady;
    this.helloInfo = hello;
    this.everReady = true;
    this.readyLink = link;
    this.connection.confirm();
    this.options.listener.ready?.(hello);
    this.wake();
    this.beat(link);
    for (const [chat, watch] of this.watched) {
      if (watch.seq !== null && watch.epoch === hello.epoch) {
        void this.replay(link, chat, watch.seq, watch.epoch);
      } else if (watch.seq !== null || reconnect) {
        // the numbers of another run of the server, or of an unknown one, mean nothing here; a chat without a number
        // cannot be replayed after a break
        watch.seq = null;
        watch.epoch = null;
        this.options.listener.snapshot?.(chat);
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
        // the link is gone, or as good as gone: the next one asks again
        this.dead(link, e);
        return;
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
        watch.epoch = null;
      }
      this.options.listener.snapshot?.(chat);
    } else {
      const parts = new Map<number, ChatEvent>();
      for (const event of replay.events) {
        if (event.type === 'stream.delta' && event.seq !== null) {
          parts.set(event.seq, event);
        }
        this.dispatch(event, true);
      }
      this.replayed.set(chat, parts);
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
    const seen = event.seq === null ? null : this.watched.get(event.chat)?.seq ?? null;
    if (event.type === 'stream.delta' && seen !== null && event.seq !== null && event.from <= seen && event.seq > seen) {
      // a joined delta whose first parts this client already has: only the rest is new
      const text = trimJoined(event, seen, this.replayed.get(event.chat));
      if (text === null) {
        this.frozen.add(streamKey(event.chat, event.stream));
      } else {
        this.dispatch({ ...event, text, from: seen + 1 }, false);
        return;
      }
    }
    this.dispatch(event, false);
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
        watch.epoch = this.helloInfo?.epoch ?? null;
      }
    }
    if (event.type === 'stream.delta' || event.type === 'stream.stop' || event.type === 'stream.start') {
      const key = streamKey(event.chat, event.stream);
      if (event.type !== 'stream.delta') {
        this.frozen.delete(key);
      } else if (this.frozen.has(key)) {
        return; // the draft stays as it is: the end of the stream brings the whole text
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

  /** Those who wait for the hello go on: it came, or the link went. */
  private wake(): void {
    const waiting = this.helloWaiters;
    this.helloWaiters = [];
    for (const resolve of waiting) {
      resolve();
    }
  }

  /** A frame of the WebSocket API that answers the oldest `chat.send` still waiting; any other is dropped. */
  private frameAnswer(params: Record<string, unknown>): void {
    const call = this.frameCalls.find(c => c.frame === undefined && c.error === null);
    if (call === undefined) {
      return;
    }
    if (params.type === 'projects' && call.kind === 'projects') {
      call.frame = params.payload;
    } else if (params.type === 'error') {
      call.error = isObj(params.payload) ? str(params.payload.message, 500) ?? '' : '';
    }
  }

  /** An unanswered call on a link that is still up: the link is treated as dead, the next one does it again. */
  private dead(link: number, e: unknown): void {
    if (e instanceof RpcError && e.code === RPC_TIMEOUT && link === this.link && this.current === 'online') {
      this.connection.restart();
    }
  }

  /**
   * Checks the link every `ping` s with a call any server answers (an unknown method is `-32601` at once): a link
   * that does not answer in `pong` s is half-open and is dropped. The browser cannot send a ping of WebSocket.
   */
  private beat(link: number): void {
    this.cancelBeat();
    this.cancelBeat = this.clock.later(this.liveness.ping * 1000, () => {
      if (link !== this.link || this.current !== 'online') {
        return;
      }
      this.rpc.call('app.ping', undefined, this.liveness.pong * 1000).then(
        () => this.beat(link),
        (e: unknown) => {
          if (e instanceof RpcError && e.unanswered) {
            this.dead(link, e);
          } else {
            this.beat(link);
          }
        },
      );
    });
  }

  private attempt(waiting: Waiting): void {
    if (waiting.inFlight || this.current !== 'online' || this.readyLink !== this.link) {
      return;
    }
    const { chat, text, files, replyTo, quote, clientId } = waiting.outgoing;
    waiting.inFlight = true;
    waiting.tried = true;
    const link = this.link;
    this.typed('chat.submit', {
      chat, text, clientId,
      ...(files === undefined || files.length === 0 ? {} : { files: files.map(file => ({ file })) }),
      ...(replyTo === undefined ? {} : { replyTo }),
      ...(replyTo === undefined || quote === undefined ? {} : { quote }),
    }, decodeReceipt).then(
      receipt => this.receipt(waiting, receipt),
      (e: unknown) => {
        if (link === this.link) {
          waiting.inFlight = false;
        }
        if (e instanceof RpcError && e.unanswered) {
          // it may or may not have arrived: the next link sends it again with the same clientId
          this.dead(link, e);
          return;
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

  private async typed<T>(method: string, params: Record<string, unknown> | undefined, decode: (v: unknown) => T | null, timeout?: number): Promise<T> {
    // spec: brief/client-app.md#чтения-разделов-управления (main repository) — an older agent answers in its own language
    const worded = WORDED.has(method) && this.options.lang !== undefined ? { ...params, lang: this.options.lang() } : params;
    const value = decode(await this.rpc.call(method, worded, timeout));
    if (value === null) {
      throw new BadAnswer(method);
    }
    return value;
  }
}

/**
 * The new part of a joined live delta whose first parts (`from`..`seen`) the client already has: the texts the replay
 * gave for those numbers, all deltas of the same stream, taken from the start of the joined text. Null — they are not
 * all known, or the text does not begin with them: the client does not guess.
 */
export function trimJoined(delta: ChatEvent & { type: 'stream.delta' }, seen: number, replayed: Map<number, ChatEvent> | undefined): string | null {
  let head = '';
  for (let seq = delta.from; seq <= seen; seq++) {
    const part = replayed?.get(seq);
    if (part === undefined || part.type !== 'stream.delta' || part.stream !== delta.stream) {
      return null;
    }
    head += part.text;
  }
  return delta.text.startsWith(head) ? delta.text.slice(head.length) : null;
}
