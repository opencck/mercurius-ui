// One signed-in agent of this carrier: the AppClient of the shared library over the carrier's dial, its events fed
// into the state reducers, and the actions the views call. Vue sees one shallow ref of the whole state: the
// reducers return new objects only where something changed.
// spec: brief/client-app.md#протокол-клиентского-приложения (main repository)
// spec: brief/client-app.md#досылка-и-квитанции — sends keep their clientId; a retry reuses it
import { currentLang } from '../i18n.js';
import { decodeModels, MODEL_REF, type DictationModelList } from './dictation-models.js';
import { computed, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue';
import {
  AppClient, MAIN_WINDOW, RPC_NOT_FOUND, RpcError, systemClock, type AppWindowRecord, type GitAccesses, type GitActed, type GitAuthor, type GitOp, type GitRemotes, type GitDeed, type GitBlame, GitBranches, GitCommit, GitCompare, GitDiff, GitLog, GitLogWish, GitOldFile, type GitRepos, type GitStatus, type SourceEdited, type SourceFile, type SourceFolder, type SourceFound, type SourceRow, type ChatInfo, type ChatSettings, type ChatItem, type ChatContexts, type ChatMember, type ChatModels, type Clock, type Command, type Dial, type Layout, type Liveness,
  type MachineCode, type ManageRead, type ManageView, type ModelsBoard, type ProjectMade, type ProjectPage, type SkillPage, type Outgoing, type ProjectFiles, type ProjectInfo, type Setting, type Withdrawn, type SidebarNodes, type State, type RunSteps, type StepDetail,
  type JobAction, type JobContext, type JobRow, type JobRunRow, type DaemonAction, type DaemonRow, type SubagentAction, type SubagentRow, type MachineAction, type MachineDisplay, type MachineRow, type WatchNext, type WatchOpen, type BrowserAnswer, type BrowserAt, type BrowserEvent, type BrowserFrame, type BrowserTabAction, type BrowserTabRow,
} from '../protocol/index.js';
import { t } from '../i18n.js';
import { sourceOfChat, tabOfChat } from '../panes/panes.js';
import '../files/words.js';
import { fill } from '../chat/words.js';
import { offlineWriter, QUEUE_FRESH, readOffline, type OfflineStore } from './offline.js';
import {
  agentAdded, chatMarked, chatsLoaded, listRead, layoutLoaded, sidebarLoaded, windowKept, windowRemoved, windowsLoaded, connectionChanged, emptyState, messagesWithdrawn, eventReceived, helloReceived, newAgent, noticeReceived,
  aroundReceived, newerReceived, offlineRestored, own, pageReceived, personalChat, projectNews, projectSeen, projectsLoaded, sendAcknowledged, sendDropped, sendFailed, sendRetried, sendStarted,
  unreadBumped, type AgentState, type ClientState,
} from '../state/index.js';

/** the one agent of this carrier (several agents come later, on the desktop) */
export const AGENT = 'main';
/** the name the answers of the agent go under */
export const AGENT_NAME = 'Mercurius';
/** a file the person attaches: the bytes the carrier sends by the ticket path */
/** `duration` — how long a video taken by the camera plays (spec: brief/client-app.md#фото-и-видео-с-камеры) */
export type Attachment = { name: string; size: number; type: string; blob: Blob; voice?: { duration: number }; duration?: number; /** the agent has the bytes already under this id (a message taken back) */ uploaded?: string };
/**
 * Sends the bytes of an upload to its ticket path (`PUT /api/app/files/<token>`); false — not sent. `sent` is told how many
 * bytes went; the signal stops it.
 */
export type PutFile = (path: string, file: Attachment, sent?: (bytes: number) => void, signal?: AbortSignal) => Promise<boolean>;
/** a file bigger than this is not offered for upload to a server that does not say its own bound (`limits.upload`) */
export const MAX_UPLOAD = 20_000_000;
/** The files of a message on their way to the agent: the one going now, and the bytes of all of them. */
export type Uploading = { name: string; sent: number; total: number };
/** the chat is read again on screen at most this often */
const READ_EVERY = 2000;
/** details of steps kept */
const STEPS_KEPT = 64;
/** the refusal of the server for a step that is not there or not this member's to see */
const NO_STEP = 'not_found';
/** the most messages the agent takes back at once */
const WITHDRAW_MAX = 50;
/** what changed is written to the device at most this often */
const KEEP_EVERY = 1000;
const systemLater = systemClock;

export interface SessionOptions {
  dial: Dial;
  /** the address of the agent as the person knows it */
  server: string;
  /** the connection changed; 'refused' with detail '401' — the device was revoked */
  onState?: (state: State, detail?: string) => void;
  /** how this carrier sends the bytes of a file; without it there are no attachments */
  putFile?: PutFile;
  clock?: Clock;
  /**
   * Whether the person looks at the window: a message that came to a chat on screen while they do not stays unread
   * until `seen`. Without it they always look.
   */
  looks?: () => boolean;
  /** the time in ms, for marking a chat read once in a while */
  now?: () => number;
  newId?: () => string;
  /** where this carrier keeps chats for work without the network; without it nothing is kept */
  offline?: OfflineStore;
}

/** `quote` — the piece of the message of `replyTo` the person selected */
export type SendOptions = { files?: Attachment[]; replyTo?: string; quote?: string };

/** A stream of a dictation: the sound by pieces, the text heard so far, the whole text at the end; null — it failed. */
export interface SpeechStreamLink {
  send(pcm: string): Promise<string | null>;
  close(): Promise<string | null>;
  cancel(): void;
}

/** A live conversation open on the server (spec: brief/client-app.md#живой-разговор, main repository). */
export interface ConversationLink {
  /** the sound, base64 of 16 kHz PCM: the utterance heard so far; null — the conversation is over */
  send(pcm: string): Promise<{ text: string; open: boolean } | null>;
  close(): Promise<void>;
  /** an answer said aloud; null — not made */
  speak(text: string): Promise<{ audio: string; type: string } | null>;
}

export interface Session {
  readonly state: ShallowRef<ClientState>;
  readonly agent: ComputedRef<AgentState>;
  /** the last error worth telling the person (a refused call), '' — none */
  readonly error: Ref<string>;
  /** the chat on screen, read as its messages come */
  readonly active: Ref<string | null>;
  /** the carrier can send files */
  readonly canAttach: boolean;
  start(url: string): void;
  /** the ping and pong of the link, from the handshake: the client checks the agent still answers */
  usePolicy(policy: Liveness): void;
  stop(): void;
  /** Shows a chat: its events are followed, its last page loaded (again on a snapshot), and it is marked read. */
  open(chat: string): Promise<void>;
  /** The chat left the screen. */
  close(chat: string): void;
  /** A pane that stays open came into sight or went behind another: only a chat in sight is read. */
  look(chat: string, visible: boolean): void;
  /** The person looks at the window again: the chats on screen are read. */
  seen(): void;
  older(chat: string): Promise<void>;
  /** the page after the window of a chat that is away from the end */
  newer(chat: string): Promise<void>;
  /** the newest page again: the window of the chat is at the end */
  latest(chat: string): Promise<void>;
  /** moves the window of a chat to a message it does not show; false — the server has no such message */
  around(chat: string, message: string): Promise<boolean>;
  /** false — nothing to send, or the text is over the agent's limit */
  send(chat: string, text: string, options?: SendOptions): boolean | Promise<boolean>;
  retry(clientId: string): void;
  drop(clientId: string): void;
  /** Takes back messages the model has not got; one not in the answer is with the agent. null — refused, the error is told. */
  withdraw(chat: string, messages: string[]): Promise<Withdrawn[] | null>;
  /** Takes the texts that never left this device out of its queue. */
  unqueue(chat: string): { text: string; replyTo: string | null; quote: string | null }[];
  stopRun(chat: string): Promise<void>;
  press(chat: string, messageId: string, data: string): Promise<void>;
  refreshChats(): Promise<void>;
  refreshProjects(): Promise<void>;
  /**
   * the path of a one-time ticket for a file of a chat (`/api/app/files/<token>`); in place of a chat — a source of
   * files, `chatOfSource`, and in place of the file its path there
   */
  fileUrl(chat: string, file: string): Promise<string>;
  /** the path a player reads a file by parts from, many times; null — the server gives none, or the file is gone */
  streamUrl(chat: string, file: string): Promise<string | null>;
  /** the largest file the agent takes */
  readonly maxUpload: ComputedRef<number>;
  /** the uploads of messages being sent, by chat */
  readonly uploading: ShallowRef<Readonly<Record<string, Uploading>>>;
  cancelUpload(chat: string): void;
  /** Whether the server offers a feature of the protocol (`app.hello` features). */
  has(feature: string): boolean;
  createChat(kind: 'private' | 'shared', title: string, project: number | null): Promise<ChatItem | null>;
  renameChat(chat: string, title: string): Promise<boolean>;
  archiveChat(chat: string, archived: boolean): Promise<boolean>;
  deleteChat(chat: string): Promise<boolean>;
  /** Deletes several chats at once; the ones the server refused come back in `refused`. */
  deleteChats(chats: string[]): Promise<{ deleted: string[]; refused: string[] }>;
  pinChat(chat: string, pinned: boolean): Promise<boolean>;
  joinChat(chat: string): Promise<boolean>;
  leaveChat(chat: string): Promise<boolean>;
  /** Makes a private chat of a project shared; false — refused (the error is told, also that the agent works there now). */
  shareChat(chat: string): Promise<boolean>;
  inviteToChat(chat: string, member: number): Promise<boolean>;
  setMentionOnly(chat: string, on: boolean): Promise<boolean>;
  setMirror(chat: string, on: boolean): Promise<boolean>;
  members(chat: string): Promise<ChatMember[] | null>;
  project(project: number): Promise<ProjectInfo | null>;
  projectFiles(project: number, path: string): Promise<ProjectFiles | null>;
  chatInfo(chat: string): Promise<ChatInfo | null>;
  /** What the settings.json files say for a chat; null — an older server or no answer. */
  chatSettings(chat: string): Promise<ChatSettings | null>;
  /** The likely next message of the member; null — none. */
  suggest(chat: string, model?: string | null): Promise<string | null>;
  /** the models this member can choose for it; empty — an older server, or none */
  suggestModels(): Promise<string[]>;
  /** The header of a chat changed (a turn ended, its model was chosen): the next reading asks the server. */
  forgetInfo(chat: string): void;
  /** What is behind the line of a step; null — nothing to show (no right, let go by its age, an older server). */
  stepDetail(chat: string, step: number, full?: boolean): Promise<StepDetail | null>;
  /** the steps of a run by its number (a link of another messenger); null — none, not this member's, or the agent cannot */
  runSteps(run: number): Promise<RunSteps | null>;
  runStep(run: number, step: number): Promise<StepDetail | null>;
  /** What the model of a chat can be (`chat.models`); null — not served, not this member's to choose, or refused. */
  chatModels(chat: string): Promise<ChatModels | null>;
  /** Gives the chat a model, null — back to the roles; false — not done (the error is told). */
  /** `category` — a category other than text (spec: brief/models.md#модель-чата-по-категориям, main repository) */
  setChatModel(chat: string, model: string | null, category?: string): Promise<boolean>;
  /** Gives the chat a thinking effort, null — back to the roles; false — not done (the error is told). */
  setChatEffort(chat: string, effort: string | null): Promise<boolean>;
  /** The contexts a private chat can work in (`chat.contexts`); null — not served or refused. */
  chatContexts(chat: string): Promise<ChatContexts | null>;
  /** Moves the conversation of the chat to a context; false — not done (the error is told). */
  setChatContext(chat: string, context: string): Promise<boolean>;
  /** A management section; a refusal or a broken answer — its text, for the place of the section. */
  manage(what: ManageRead): Promise<ManageView | { error: string }>;
  /** A skill to read, or a file of it; a refusal — its text. */
  skill(project: number | null, name: string, file: string | null): Promise<SkillPage | { error: string }>;
  /** Switches a skill on or off; null — done, else why not. */
  turnSkill(project: number | null, name: string, on: boolean): Promise<string | null>;
  /** The settings of a project as data, for its form. */
  projectPage(project: number): Promise<ProjectPage | { error: string }>;
  /** One change of a project; `error` — it did not reach the server. */
  projectEdit(project: number, action: string, args: Record<string, string | number>): Promise<{ ok: boolean; text: string } | { error: string }>;
  /** A new project by its name; the list has it before the answer comes. */
  createProject(name: string): Promise<ProjectMade | { error: string }>;
  /** Deletes a project; `name` — what the person saw in the question. */
  deleteProject(project: number, name: string): Promise<ProjectMade | { error: string }>;
  /** The project on screen now (null — without one): nothing new is marked in it while the person looks. */
  showProject(project: number | null): void;
  /** spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) */
  jobContexts(): Promise<JobContext[] | { error: string }>;
  jobs(context: string): Promise<{ context: string; items: JobRow[] } | { error: string }>;
  jobAct(id: number, action: JobAction): Promise<{ ok: boolean; text: string } | { error: string }>;
  jobRuns(id: number): Promise<JobRunRow[] | { error: string }>;
  daemons(context: string): Promise<{ context: string; items: DaemonRow[] } | { error: string }>;
  daemonAct(id: number, action: DaemonAction): Promise<{ ok: boolean; text: string } | { error: string }>;
  daemonLog(id: number): Promise<string | { error: string }>;
  subagents(context: string): Promise<{ context: string; items: SubagentRow[] } | { error: string }>;
  /** The files of a context (`explorer` in the features): its sources, folders, a file, names found. */
  explorerSources(context: string): Promise<SourceRow[] | { error: string }>;
  explorerList(source: string, paths: string[]): Promise<SourceFolder[] | { error: string }>;
  explorerRead(source: string, path: string, consent?: boolean): Promise<SourceFile | { error: string }>;
  explorerFind(source: string, query: string): Promise<SourceFound | { error: string }>;
  /** changes of files (`explorer.edit` in the features) */
  explorerWrite(source: string, path: string, text: string, sha256: string, consent?: boolean): Promise<SourceEdited | { error: string }>;
  explorerMake(source: string, path: string, kind: 'file' | 'folder', consent?: boolean): Promise<SourceEdited | { error: string }>;
  explorerMove(source: string, path: string, to: string, consent?: boolean): Promise<SourceEdited | { error: string }>;
  explorerDrop(source: string, path: string, forever?: boolean): Promise<SourceEdited | { error: string }>;
  /** the folders of a machine on the screen; for how many seconds it tells of them */
  explorerWatch(source: string, paths: string[]): Promise<number>;
  /** git of a source (`explorer.git` in the features): its repositories, the state of one, the changes of a file. */
  gitRepos(source: string): Promise<GitRepos | { error: string }>;
  gitStatus(source: string, repo: string): Promise<GitStatus | { error: string }>;
  gitDiff(source: string, repo: string, path: string, base: string, consent?: boolean, o?: { revision?: string; from?: string }): Promise<GitDiff | { error: string }>;
  gitLog(source: string, repo: string, o: GitLogWish): Promise<GitLog | { error: string }>;
  gitCommit(source: string, repo: string, revision: string): Promise<GitCommit | { error: string }>;
  /** `explorer.branches` in the features */
  gitBranches(source: string, repo: string): Promise<GitBranches | { error: string }>;
  gitCompare(source: string, repo: string, from: string, to: string): Promise<GitCompare | { error: string }>;
  gitBlame(source: string, repo: string, path: string, consent?: boolean): Promise<GitBlame | { error: string }>;
  gitFile(source: string, repo: string, path: string, revision: string, consent?: boolean): Promise<GitOldFile | { error: string }>;
  gitCreate(source: string): Promise<GitDeed | { error: string }>;
  gitDrop(source: string, agreed?: boolean): Promise<GitDeed | { error: string }>;
  /** what a person does to a repository (`explorer.act` in the features) */
  gitAct(source: string, repo: string, op: GitOp, fields?: Record<string, unknown>): Promise<GitActed | { error: string }>;
  gitRemotes(source: string, repo: string): Promise<GitRemotes | { error: string }>;
  gitAccesses(source: string): Promise<GitAccesses | { error: string }>;
  gitAccess(source: string, url: string, kind: 'secret' | 'key', name: string, user: string): Promise<GitActed | { error: string }>;
  gitAuthor(set?: GitAuthor): Promise<GitAuthor | { error: string }>;
  machines(context: string): Promise<{ context: string; items: MachineRow[] } | { error: string }>;
  machineDisplays(context: string, id: number): Promise<{ displays: MachineDisplay[] } | { error: string }>;
  machineWatchOpen(context: string, id: number, kind: 'screen' | 'audio', target: string): Promise<WatchOpen | { error: string }>;
  machineWatchNext(watch: string, after: number): Promise<WatchNext | { error: string }>;
  machineWatchClose(watch: string): Promise<{ ok: true } | { error: string }>;
  machineWatcherForget(id: number, member: number, kind: 'screen' | 'audio'): Promise<{ ok: true } | { error: string }>;
  machineAct(context: string, id: number, action: MachineAction): Promise<{ ok: true } | { error: string }>;
  browserTabs(context: string): Promise<{ context: string; items: BrowserTabRow[]; note: string } | { error: string }>;
  browserShot(context: string, profile: string, id: string, small: boolean): Promise<{ jpeg: string | null; url: string } | { error: string }>;
  browserTabAct(context: string, id: string, action: BrowserTabAction): Promise<{ ok: boolean; text: string } | { error: string }>;
  // spec: brief/internet.md#управление-вкладкой (main repository) — a person acts in a tab; `gone` — there is no such tab
  browserFrame(at: BrowserAt, panel: string, control: boolean, after: number, hash: string, wait: number): Promise<BrowserFrame | { error: string; gone: boolean }>;
  browserInput(at: BrowserAt, events: BrowserEvent[]): Promise<BrowserDone>;
  browserGo(at: BrowserAt, op: 'back' | 'forward' | 'reload' | 'open', url?: string): Promise<BrowserDone>;
  browserWindow(at: BrowserAt, op: 'close' | 'switch', n: number): Promise<BrowserDone>;
  browserAnswer(at: BrowserAt, ask: string, answer: BrowserAnswer): Promise<BrowserDone>;
  browserCopy(at: BrowserAt, cut: boolean): Promise<BrowserDone & { copied: string }>;
  /** the files the page asked for go to it; `sent` is told the part of them that went */
  browserFiles(at: BrowserAt, ask: string, files: File[], sent: (part: number) => void, signal: AbortSignal): Promise<BrowserDone>;
  subagentAct(id: number, action: SubagentAction, position?: number, text?: string): Promise<{ ok: boolean; text: string } | { error: string }>;
  /** The models of the agent for the section «Модели» (`manage.models`). */
  manageModels(): Promise<ModelsBoard | { error: string }>;
  /** The models of the catalog for the list of a category (spec: brief/models.md#списки-категорий-в-клиентском-приложении, main repository). */
  modelCatalog(category: string, query: string): Promise<{ id: string; detail: string }[]>;
  /** The settings of the agent for a form (owner of the agent only); a refusal — its text. */
  settings(): Promise<Setting[] | { error: string }>;
  /** A code to connect this computer as a machine; a refusal — its text (no right, too many codes). */
  machineCode(os: string, arch: string): Promise<MachineCode | { error: string }>;
  /** the commands of the member, asked once per session */
  commands(): Promise<Command[]>;
  /** The layout of the console view of a project (null — chats without a project) in a window, as the server keeps it. */
  layout(project: number | null, window?: string): Promise<Layout | null>;
  /** Keeps the layout of a project in a window on the server; the new version, or null when it was refused. */
  putLayout(project: number | null, layout: Record<string, unknown>, window?: string): Promise<number | null>;
  /** The windows of the app of the member, read again (`windows` in the features); null — refused or not offered. */
  windows(): Promise<AppWindowRecord[] | null>;
  /** Keeps a window; it is in the state at once. */
  putWindow(window: AppWindowRecord): Promise<AppWindowRecord | null>;
  /** Forgets a window of the app. */
  removeWindow(id: string): Promise<boolean>;
  /**
   * The text of a dictation (a sound recorded holding the space bar) for an input; null — refused or not recognised,
   * the reason in `error`.
   */
  dictate(sound: Blob, type: string, model?: string): Promise<string | null>;
  /** The models the member may dictate with (`dictation.models`); null — the server offers no choice or refused. */
  dictationModels(): Promise<DictationModelList | null>;
  /** Asks the agent again what it offers (`app.hello` features): a service of the agent may have come up or fallen. */
  refreshFeatures(): Promise<void>;
  /** A stream of a dictation while the agent has a model that takes one (`dictation.stream`); null — none opened. */
  openSpeechStream(model?: string): Promise<SpeechStreamLink | null>;
  /**
   * A live conversation in a chat (`conversation`); null — the server offers none or refused. `speakers` false — the
   * voices are not told apart; `voice` — the model the answers are said with, one of speechVoices().
   */
  openConversation(chat: string, options?: { speakers?: boolean; voice?: string }): Promise<ConversationLink | null>;
  /** The model a live conversation is recognised with (always the server's); null — none or not told. */
  conversationModel(): Promise<string | null>;
  /** The models of speech synthesis the device may choose for the answers (`conversation.voice`); null — none. */
  speechVoices(): Promise<{ id: string; title: string }[] | null>;
  /** The open nodes of the list of chats as the server keeps them; null — the server keeps none (no `sidebar`) or refused. */
  sidebarNodes(): Promise<SidebarNodes | null>;
  /** Keeps the open nodes of the list on the server; the new version, or null. */
  putSidebarNodes(nodes: Record<string, boolean>): Promise<number | null>;
}

/** the server's answer to too many calls a minute: said in words, not as its code */
const TOO_OFTEN = -32005;
const messageOf = (e: unknown): string => (e instanceof RpcError && e.code === TOO_OFTEN ? t('error.tooOften')
  : (e instanceof RpcError || e instanceof Error ? e.message : String(e))).slice(0, 300);
/** What a page did not get, in words. */
const undone = (e: unknown): BrowserDone => ({ ok: false, text: messageOf(e) });
const REFUSALS: readonly string[] = ['not_found', 'forbidden', 'path', 'folder', 'file', 'machine', 'title'];
/** The same of the explorer and of git: the server names a reason, the person is told it in words. */
const sourceError = (e: unknown): { error: string } => ({ error: e instanceof RpcError && REFUSALS.includes(e.message) ? t('files.error.' + e.message) : messageOf(e) });
/**
 * A chat opened again so soon is not read again: its page came a moment ago and the chat is followed, so what
 * happens there comes as events. Switching the views quickly made a reading per chat per switch and ran into the
 * bound of the server.
 *
 * spec: brief/client-app.md#пределы-частоты-в-клиенте (main repository)
 */
const FRESH_MS = 15000;

export type BrowserDone = { ok: boolean; text: string };

export function createSession(options: SessionOptions): Session {
  const state = shallowRef<ClientState>(agentAdded(emptyState(), newAgent(AGENT, options.server)));
  const agent = computed(() => own(state.value.agents, AGENT)!);
  const error = ref('');
  const active = ref<string | null>(null);
  const now = options.now ?? Date.now;
  const looks = options.looks ?? (() => true);
  /** chats whose conversation is on screen: loaded after each hello that needs it */
  const shown = new Set<string>();
  /** the chats in sight now: several panes of a console are read at once */
  const sight = new Set<string>();
  /** the project on screen; undefined — none was told yet */
  let onScreen: number | null | undefined;
  /** Something ended in a project: marked unless the person looks at it. */
  const ended = (project: number | null): void => {
    if (project !== onScreen || !looks()) {
      apply(s => projectNews(s, AGENT, project));
    }
  };
  /** when each chat was last marked read, so a stream of messages marks it once in a while */
  const readAt = new Map<string, number>();
  /** a mark held back by the pace, sent when the pace allows: the chat read on screen is read on the server too */
  const heldMarks = new Map<string, () => void>();
  /** the list is read once at a time; a change during a read asks for one more */
  let listing: Promise<void> | null = null;
  let listAgain = false;
  let commandList: Promise<Command[]> | null = null;
  let commandLang = currentLang();
  const clock = options.clock ?? systemLater;
  /** writes what changed to the device; null — nothing is kept (no store, not read back yet, or stopped) */
  let keep: ((a: AgentState) => Promise<void>) | null = null;
  let keepTimer: (() => void) | null = null;
  const apply = (change: (s: ClientState) => ClientState): void => {
    const before = agent.value.pending;
    state.value = change(state.value);
    if (keep !== null && agent.value.pending !== before) {
      // the queue is written at once: a send the server took must not wait in the store to be sent again
      keepTimer?.();
      keepTimer = null;
      void keep(agent.value);
      return;
    }
    if (keep !== null && keepTimer === null) {
      keepTimer = clock.later(KEEP_EVERY, () => {
        keepTimer = null;
        void keep?.(agent.value);
      });
    }
  };
  const fail = (e: unknown): void => {
    error.value = messageOf(e);
  };
  const has = (feature: string): boolean => agent.value.features.includes(feature);
  async function refreshFeatures(): Promise<void> {
    const hello = await client.refreshHello().catch(() => null);
    if (hello !== null) {
      apply(s => helloReceived(s, AGENT, hello));
    }
  }
  /** when the page of each chat was read last; forgotten when the link is down, since events were missed then */
  const loadedAt = new Map<string, number>();
  /** the header of each chat read a moment ago, and a reading going now: asked again, it is not asked twice */
  const infos = new Map<string, { at: number; got: Promise<ChatInfo | null> }>();

  const client = new AppClient({
    dial: options.dial,
    lang: currentLang,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.newId === undefined ? {} : { newId: options.newId }),
    listener: {
      state: (next, detail) => {
        if (next !== 'online') {
          loadedAt.clear();
          infos.clear();
        }
        apply(s => connectionChanged(s, AGENT, next, detail));
        options.onState?.(next, detail);
      },
      ready: (hello) => {
        apply(s => helloReceived(s, AGENT, hello));
        commandList = null;
        void refreshChats();
        // a chat shown before the first hello (or while offline) has no page yet
        for (const chat of shown) {
          if (own(agent.value.conversations, chat)?.older === undefined) {
            void load(chat);
          }
        }
        if (looks()) {
          for (const chat of sight) {
            markRead(chat, true);
          }
        }
      },
      event: (event, replayed) => {
        const before = own(agent.value.conversations, event.chat)?.status;
        apply(s => eventReceived(s, AGENT, event, AGENT_NAME));
        if (!replayed && event.type === 'status' && event.status === 'idle' && (before === 'working' || before === 'waiting') && !(sight.has(event.chat) && looks())) {
          ended(own(agent.value.chats, event.chat)?.project ?? null);
        }
        // an answer comes as a message, as a file, or as the end of its stream that became a message
        const came = (event.type === 'message' && event.message.member !== agent.value.member?.id) || event.type === 'file' || (event.type === 'stream.stop' && event.message !== null);
        if (!came || replayed) {
          return;
        }
        if (sight.has(event.chat) && looks()) {
          markRead(event.chat, false);
        } else {
          apply(s => unreadBumped(s, AGENT, event.chat));
        }
      },
      notice: (notice) => {
        apply(s => noticeReceived(s, AGENT, notice));
        if (notice.type === 'chats.changed') {
          void refreshChats();
        }
        if (notice.type === 'agent.changed') {
          void refreshFeatures();
        }
        if (notice.type === 'projects.changed') {
          void refreshProjects();
          void refreshChats();
        }
        if (notice.type === 'jobs.changed' && notice.ended) {
          ended(notice.project);
        }
      },
      snapshot: (chat) => {
        void load(chat);
      },
      sent: (outgoing, receipt) => apply(s => sendAcknowledged(s, AGENT, outgoing.clientId, receipt)),
      refused: (outgoing, e) => apply(s => sendFailed(s, AGENT, outgoing.clientId, e.message)),
    },
  });

  let stopped = false;
  /**
   * What the device kept is shown first and the sends it kept wait for the link again, with their own clientId; the
   * link starts after that, so nothing it brings is overwritten by older data.
   */
  /** sends kept from the last time: whether the agent has them is not known */
  const kept = new Set<string>();
  const restored: Promise<void> = (async () => {
    const store = options.offline;
    if (store === undefined) {
      return;
    }
    const data = await readOffline(store);
    if (stopped) {
      return;
    }
    apply(s => offlineRestored(s, AGENT, data));
    for (const { at, error: refused, ...outgoing } of data.queue) {
      kept.add(outgoing.clientId);
      apply(s => sendStarted(s, AGENT, outgoing));
      if (refused !== undefined) {
        // the server refused it before: it waits for the person, not for the link
        apply(s => sendFailed(s, AGENT, outgoing.clientId, refused));
      } else if (now() - at > QUEUE_FRESH) {
        // too old to send on its own: the person sends it again (the same clientId) or drops it
        apply(s => sendFailed(s, AGENT, outgoing.clientId, t('queuedOld')));
      } else {
        submit(outgoing);
      }
    }
    keep = offlineWriter(store, data.stored, data.queue, now);
    void keep(agent.value);
  })();

  /** The chats in sight with something unread are read, while the person looks. */
  function readSight(force: boolean): void {
    if (looks()) {
      for (const chat of sight) {
        if ((own(agent.value.chats, chat)?.unread ?? 0) > 0) {
          markRead(chat, force);
        }
      }
    }
  }

  /** Marks a chat read on the server (when it can) and here; `force` — now, not once in a while. */
  function markRead(chat: string, force: boolean): void {
    apply(s => chatMarked(s, AGENT, chat, { read: true }));
    if (!has('marks') || client.state !== 'online') {
      return;
    }
    const wait = READ_EVERY - (now() - (readAt.get(chat) ?? -Infinity));
    if (!force && wait > 0) {
      // too soon: one mark later, not none — or the chat comes back unread
      if (!heldMarks.has(chat)) {
        heldMarks.set(chat, clock.later(wait, () => {
          heldMarks.delete(chat);
          markRead(chat, true);
        }));
      }
      return;
    }
    heldMarks.get(chat)?.();
    heldMarks.delete(chat);
    readAt.set(chat, now());
    client.readChat(chat).catch(() => undefined);
  }

  async function load(chat: string): Promise<void> {
    try {
      loadedAt.set(chat, now());
      const asked = new Set(own(agent.value.conversations, chat)?.tail.map(x => x.id));
      const page = await client.history(chat);
      apply(s => pageReceived(s, AGENT, chat, page, false, asked));
    } catch (e) {
      if (!(e instanceof RpcError && e.unanswered)) {
        fail(e);
      }
    }
  }

  async function readChats(): Promise<void> {
    try {
      const chats = await client.chats();
      apply(s => listRead(chatsLoaded(s, AGENT, chats), AGENT, 'chats'));
      readSight(false);
    } catch (e) {
      fail(e);
    }
  }

  async function refreshProjects(): Promise<void> {
    try {
      const projects = await client.projects();
      apply(s => listRead(projectsLoaded(s, AGENT, projects), AGENT, 'projects'));
    } catch (e) {
      fail(e);
    }
  }

  /** Reads the list of chats; asked again while it reads, it reads once more after, not once per ask. */
  function refreshChats(): Promise<void> {
    if (listing !== null) {
      listAgain = true;
      return listing;
    }
    listing = (async () => {
      do {
        listAgain = false;
        await readChats();
      } while (listAgain);
      listing = null;
    })();
    return listing;
  }

  /**
   * Deletes a selection of chats: in calls of up to 50 where the server takes a list (`bulk`), else one call per chat.
   * The chats the server refused are named back; the list is read again after.
   * spec: brief/client-app.md#чаты-клиентского-приложения — выбор нескольких чатов
   */
  async function deleteChats(chats: string[]): Promise<{ deleted: string[]; refused: string[] }> {
    const deleted: string[] = [];
    const refused: string[] = [];
    try {
      if (has('bulk')) {
        for (let i = 0; i < chats.length; i += 50) {
          const r = await client.deleteChats(chats.slice(i, i + 50));
          deleted.push(...r.deleted);
          refused.push(...r.refused.map(x => x.chat));
        }
      } else {
        for (const chat of chats) {
          try {
            await client.deleteChat(chat);
            deleted.push(chat);
          } catch {
            refused.push(chat);
          }
        }
      }
    } catch (e) {
      fail(e);
      refused.push(...chats.filter(c => !deleted.includes(c) && !refused.includes(c)));
    }
    void refreshChats();
    return { deleted, refused };
  }

  /** Runs an action of the list of chats; the list is read again after it (the event may come later). */
  async function act(run: () => Promise<unknown>): Promise<boolean> {
    try {
      await run();
      // a refusal told before is over: the person has done it now
      error.value = '';
      void refreshChats();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function ask<T>(run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch (e) {
      fail(e);
      return null;
    }
  }

  /** Sends one outgoing; the receipt and a refusal come through the listener, a broken link keeps it waiting. */
  function submit(outgoing: Outgoing): void {
    client.submit(outgoing).catch(() => undefined);
  }

  const uploading = shallowRef<Readonly<Record<string, Uploading>>>({});
  const stops = new Map<string, AbortController>();

  /**
   * Uploads the files of a message one by one; their ids in the order of the files, or null when one was refused (the
   * error is told) or the person stopped it. The big ones go first: the server keeps a small one only for minutes.
   */
  async function uploads(chat: string, files: Attachment[]): Promise<string[] | null> {
    const put = options.putFile;
    if (put === undefined) {
      error.value = t('unavailable');
      return null;
    }
    const ids = new Map<Attachment, string>();
    const stop = new AbortController();
    const fresh = files.filter(f => f.uploaded === undefined);
    files.forEach(f => f.uploaded !== undefined && ids.set(f, f.uploaded));
    const total = fresh.reduce((n, f) => n + f.size, 0);
    let done = 0;
    const tell = (f: Attachment, sent: number): void => {
      uploading.value = { ...uploading.value, [chat]: { name: f.name, sent: done + Math.min(sent, f.size), total } };
    };
    stops.set(chat, stop);
    try {
      for (const f of [...fresh].sort((a, b) => Number(b.size > MAX_UPLOAD) - Number(a.size > MAX_UPLOAD))) {
        tell(f, 0);
        const ticket = await client.upload(chat, f.name, f.size, f.type === '' ? undefined : f.type, f.voice, false, f.duration);
        const sent = !stop.signal.aborted && await put(ticket.url, f, n => tell(f, n), stop.signal);
        if (stop.signal.aborted) {
          return null;
        }
        if (!sent) {
          error.value = fill('notUploaded', { name: f.name });
          return null;
        }
        done += f.size;
        ids.set(f, ticket.file);
      }
      return files.map(f => ids.get(f)!);
    } catch (e) {
      fail(e);
      return null;
    } finally {
      stops.delete(chat);
      uploading.value = Object.fromEntries(Object.entries(uploading.value).filter(([c]) => c !== chat));
    }
  }

  function sendText(chat: string, body: string, files: string[] | undefined, replyTo: string | undefined, quote?: string): void {
    const outgoing = client.prepare({
      chat, text: body, ...(files === undefined ? {} : { files }), ...(replyTo === undefined ? {} : { replyTo }),
      ...(replyTo === undefined || quote === undefined ? {} : { quote }),
    });
    apply(s => sendStarted(s, AGENT, outgoing));
    submit(outgoing);
  }

  // what is behind the steps, one question at a time: a feed scrolled over asks for many. That there is nothing to
  // see is kept like an answer; any other failure is not: it is asked again
  const known = new Map<string, StepDetail | null>();
  let turn: Promise<unknown> = Promise.resolve();
  function details(chat: string, step: number, full: boolean): Promise<StepDetail | null> {
    const key = `${chat}\n${String(step)}${full ? ' full' : ''}`;
    if (known.has(key)) {
      return Promise.resolve(known.get(key) ?? null);
    }
    const asked = turn.then(async () => {
      if (known.has(key)) {
        return known.get(key) ?? null;
      }
      try {
        known.set(key, await client.stepDetail(chat, step, full));
      } catch (e) {
        // only «there is none for you» is an answer; too many questions at once and a lost link pass
        if (!(e instanceof RpcError) || e.message !== NO_STEP) {
          return null;
        }
        known.set(key, null);
      }
      if (known.size > STEPS_KEPT) {
        known.delete(known.keys().next().value!);
      }
      return known.get(key) ?? null;
    });
    turn = asked;
    return asked;
  }

  return {
    state,
    agent,
    error,
    active,
    canAttach: options.putFile !== undefined,
    start: (url) => {
      if (options.offline === undefined) {
        client.start(url);
        return;
      }
      void restored.then(() => {
        if (!stopped) {
          client.start(url);
        }
      });
    },
    usePolicy: (policy) => client.usePolicy(policy),
    stop: () => {
      // nothing more is written: the carrier may wipe the store right after
      stopped = true;
      keep = null;
      keepTimer?.();
      keepTimer = null;
      shown.clear();
      sight.clear();
      for (const cancel of heldMarks.values()) {
        cancel();
      }
      heldMarks.clear();
      client.stop();
    },
    async open(chat) {
      shown.add(chat);
      sight.add(chat);
      active.value = chat;
      client.follow(chat);
      if (client.state === 'online' && client.hello !== null) {
        // a chat with nothing unread is read on the server already: no mark at each opening
        if ((own(agent.value.chats, chat)?.unread ?? 0) > 0) {
          markRead(chat, true);
        }
        if (now() - (loadedAt.get(chat) ?? -Infinity) >= FRESH_MS) {
          await load(chat);
        }
      }
    },
    seen() {
      readSight(true);
      if (onScreen !== undefined && looks()) {
        const project = onScreen;
        apply(s => projectSeen(s, AGENT, project));
      }
    },
    look(chat, visible) {
      if (visible) {
        sight.add(chat);
        readSight(true);
      } else {
        sight.delete(chat);
      }
    },
    close(chat) {
      sight.delete(chat);
      if (active.value === chat) {
        active.value = null;
      }
      // a mark held back goes now: the chat leaves the screen read
      if (heldMarks.has(chat)) {
        markRead(chat, true);
      }
    },
    async older(chat) {
      const before = own(agent.value.conversations, chat)?.older;
      if (typeof before !== 'number') {
        return;
      }
      try {
        const page = await client.history(chat, before);
        apply(s => pageReceived(s, AGENT, chat, page, true));
      } catch (e) {
        fail(e);
      }
    },
    async newer(chat) {
      const after = own(agent.value.conversations, chat)?.newer;
      if (typeof after !== 'number') {
        return;
      }
      try {
        const page = await client.historyAfter(chat, after);
        apply(s => newerReceived(s, AGENT, chat, page, after));
      } catch (e) {
        fail(e);
      }
    },
    latest: load,
    async around(chat, message) {
      if (!agent.value.features.includes('newer')) {
        return false;
      }
      try {
        const page = await client.historyAt(chat, message);
        if (page.items.length === 0) {
          return false;
        }
        apply(s => aroundReceived(s, AGENT, chat, page));
        // the messages after it, so it is not the last line on screen
        await this.newer(chat);
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    send(chat, text, opts = {}) {
      // spec: brief/client-app.md#окно-ленты (main repository) — who writes looks at the end of the chat
      if (typeof own(agent.value.conversations, chat)?.newer === 'number') {
        void load(chat);
      }
      const body = text.trim();
      const files = opts.files ?? [];
      // the server counts characters (code points)
      const limits = agent.value.limits;
      if (body === '' && files.length === 0) {
        return false;
      }
      if (limits !== null && [...body].length > limits.text) {
        error.value = fill('tooLong', { n: limits.text });
        return false;
      }
      if (limits !== null && files.length > limits.files) {
        error.value = fill('tooManyFiles', { n: limits.files });
        return false;
      }
      if (files.length === 0) {
        sendText(chat, body, undefined, opts.replyTo, opts.quote);
        return true;
      }
      return uploads(chat, files).then((ids) => {
        if (ids === null) {
          return false;
        }
        sendText(chat, body, ids, opts.replyTo, opts.quote);
        return true;
      });
    },
    retry(clientId) {
      const p = own(agent.value.pending, clientId);
      if (p === undefined || p.status !== 'failed') {
        return;
      }
      apply(s => sendRetried(s, AGENT, clientId));
      // the same clientId: the server answers a repeat with the same receipt, never a second message
      const outgoing: Outgoing = { chat: p.chat, text: p.text, clientId: p.clientId, ...(p.files === undefined ? {} : { files: p.files }), ...(p.replyTo === undefined ? {} : { replyTo: p.replyTo }), ...(p.quote === undefined ? {} : { quote: p.quote }) };
      submit(outgoing);
    },
    drop(clientId) {
      client.forget(clientId);
      apply(s => sendDropped(s, AGENT, clientId));
    },
    async withdraw(chat, messages) {
      const ids = messages.slice(0, WITHDRAW_MAX);
      try {
        const back = await client.withdraw(chat, ids);
        apply(s => messagesWithdrawn(s, AGENT, chat, ids, back.map(b => b.message)));
        return back;
      } catch (e) {
        fail(e);
        return null;
      }
    },
    unqueue(chat) {
      const taken = Object.values(agent.value.pending)
        .filter(p => p.chat === chat && p.status === 'sending' && (p.files?.length ?? 0) === 0 && !kept.has(p.clientId) && client.untried(p.clientId));
      for (const p of taken) {
        client.forget(p.clientId);
        apply(s => sendDropped(s, AGENT, p.clientId));
      }
      return taken.map(p => ({ text: p.text, replyTo: p.replyTo ?? null, quote: p.quote ?? null }));
    },
    async stopRun(chat) {
      await client.stopRun(chat).catch(fail);
    },
    async press(chat, messageId, data) {
      const m = agent.value.member;
      // an older server takes a press of the member's main private chat alone
      await (has('press') && (m === null || chat !== personalChat(m.id)) ? client.chatPress(chat, messageId, data) : client.press(messageId, data)).catch(fail);
    },
    refreshChats,
    refreshProjects,
    async fileUrl(chat, file) {
      const tab = tabOfChat(chat);
      if (tab !== null) {
        return client.browserSaved(tab, file);
      }
      const from = sourceOfChat(chat);
      if (from === null) {
        return (await client.fileUrl(chat, file)).url;
      }
      const got = await client.explorerRead(from.source, file, from.consent);
      if (got.url === null) {
        throw new Error(t('files.secret'));
      }
      return got.url;
    },
    streamUrl: (chat, file) => (has('stream') ? client.fileUrl(chat, file, true).then(ticket => ticket.url, () => null) : Promise.resolve(null)),
    maxUpload: computed(() => agent.value.limits?.upload ?? MAX_UPLOAD),
    uploading,
    cancelUpload(chat) {
      stops.get(chat)?.abort();
    },
    has,
    createChat: (kind, title, project) => ask(async () => {
      const chat = await client.createChat(kind, title, project);
      // shown at once: the view opens it before the list is read again
      apply(s => chatsLoaded(s, AGENT, [...Object.values(own(s.agents, AGENT)?.chats ?? {}), chat]));
      void refreshChats();
      return chat;
    }),
    renameChat: (chat, title) => act(() => client.renameChat(chat, title)),
    archiveChat: (chat, archived) => act(() => client.archiveChat(chat, archived)),
    deleteChat: (chat) => act(() => client.deleteChat(chat)),
    deleteChats,
    async pinChat(chat, pinned) {
      if (!has('marks')) {
        return false;
      }
      apply(s => chatMarked(s, AGENT, chat, { pinned }));
      const done = await act(() => client.pinChat(chat, pinned));
      if (!done) {
        // refused (too many pinned): the list says what is true
        void refreshChats();
      }
      return done;
    },
    joinChat: (chat) => act(() => client.joinChat(chat)),
    leaveChat: (chat) => act(() => client.leaveChat(chat)),
    shareChat: (chat) => act(() => client.shareChat(chat).catch((e: unknown) => {
      throw e instanceof RpcError && e.message === 'busy' ? new Error(t('shareBusy')) : e;
    })),
    inviteToChat: (chat, member) => act(() => client.inviteToChat(chat, member)),
    setMentionOnly: (chat, on) => act(() => client.setMentionOnly(chat, on)),
    setMirror: (chat, on) => act(() => client.setMirror(chat, on)),
    members: (chat) => (has('members') ? ask(() => client.chatMembers(chat)) : Promise.resolve(null)),
    project: (project) => (has('project') ? ask(() => client.project(project)) : Promise.resolve(null)),
    projectFiles: (project, path) => (has('project') ? ask(() => client.projectFiles(project, path)) : Promise.resolve(null)),
    runSteps: run => (has('runs') ? client.runSteps(run).catch(() => null) : Promise.resolve(null)),
    runStep: (run, step) => (has('runs') ? client.runStep(run, step).catch(() => null) : Promise.resolve(null)),
    stepDetail: (chat, step, full = false) => (has('steps') ? details(chat, step, full) : Promise.resolve(null)),
    chatInfo: (chat) => {
      if (!has('info')) {
        return Promise.resolve(null);
      }
      const kept = infos.get(chat);
      if (kept !== undefined && now() - kept.at < FRESH_MS) {
        return kept.got;
      }
      const got = client.chatInfo(chat).catch(() => null);
      infos.set(chat, { at: now(), got });
      return got;
    },
    chatSettings: (chat) => (has('settings') ? client.chatSettings(chat).catch(() => null) : Promise.resolve(null)),
    suggestModels: () => (has('suggest.models') ? client.suggestModels().catch(() => []) : Promise.resolve([])),
    suggest: (chat, model = null) => (has('suggest') ? client.chatSuggest(chat, has('suggest.models') ? model : null).then(text => (text === '' ? null : text), () => null) : Promise.resolve(null)),
    forgetInfo: (chat) => {
      infos.delete(chat);
    },
    chatModels: (chat) => (has('model') ? ask(() => client.chatModels(chat)) : Promise.resolve(null)),
    setChatModel: (chat, model, category) => (has('model') ? ask(async () => {
      await client.setChatModel(chat, model, category);
      return true;
    }).then(done => done === true) : Promise.resolve(false)),
    setChatEffort: (chat, effort) => (has('model') ? ask(async () => {
      await client.setChatEffort(chat, effort);
      return true;
    }).then(done => done === true) : Promise.resolve(false)),
    chatContexts: (chat) => (has('context') ? ask(() => client.chatContexts(chat)) : Promise.resolve(null)),
    setChatContext: (chat, context) => (has('context') ? ask(async () => {
      await client.setChatContext(chat, context);
      return true;
    }).then(done => done === true) : Promise.resolve(false)),
    manage: (what) => client.manage(what, t).catch((e: unknown) => ({ error: messageOf(e) })),
    skill: (project, name, file) => client.skill(project, name, file).catch((e: unknown) => ({ error: messageOf(e) })),
    turnSkill: (project, name, on) => client.turnSkill(project, name, on).then(() => null, (e: unknown) => messageOf(e)),
    manageModels: () => client.manageModels().catch((e: unknown) => ({ error: messageOf(e) })),
    projectPage: project => client.projectPage(project).catch((e: unknown) => ({ error: messageOf(e) })),
    async createProject(name) {
      try {
        const made = await client.projectCreate(name);
        if (made.ok) {
          await refreshProjects();
        }
        return made;
      } catch (e) {
        return { error: messageOf(e) };
      }
    },
    async deleteProject(project, name) {
      try {
        const done = await client.projectDelete(project, name);
        if (done.ok) {
          await Promise.all([refreshProjects(), refreshChats()]);
        }
        return done;
      } catch (e) {
        return { error: messageOf(e) };
      }
    },
    showProject(project) {
      onScreen = project;
      if (looks()) {
        apply(s => projectSeen(s, AGENT, project));
      }
    },
    projectEdit: (project, action, args) => client.projectEdit(project, action, args).catch((e: unknown) => ({ error: messageOf(e) })),
    jobContexts: () => client.jobContexts().catch((e: unknown) => ({ error: messageOf(e) })),
    jobs: context => client.jobs(context).catch((e: unknown) => ({ error: messageOf(e) })),
    jobAct: (id, action) => client.jobAct(id, action).catch((e: unknown) => ({ error: messageOf(e) })),
    jobRuns: id => client.jobRuns(id).catch((e: unknown) => ({ error: messageOf(e) })),
    daemons: context => client.daemons(context).catch((e: unknown) => ({ error: messageOf(e) })),
    daemonAct: (id, action) => client.daemonAct(id, action).catch((e: unknown) => ({ error: messageOf(e) })),
    daemonLog: id => client.daemonLog(id).catch((e: unknown) => ({ error: messageOf(e) })),
    subagents: context => client.subagents(context).catch((e: unknown) => ({ error: messageOf(e) })),
    machineDisplays: (context, id) => client.machineDisplays(context, id).catch((e: unknown) => ({ error: messageOf(e) })),
    machineWatchOpen: (context, id, kind, target) => client.machineWatchOpen(context, id, kind, target).catch((e: unknown) => ({ error: messageOf(e) })),
    machineWatchNext: (watch, after) => client.machineWatchNext(watch, after).catch((e: unknown) => ({ error: messageOf(e) })),
    machineWatchClose: watch => client.machineWatchClose(watch).catch((e: unknown) => ({ error: messageOf(e) })),
    machineWatcherForget: (id, member, kind) => client.machineWatcherForget(id, member, kind).catch((e: unknown) => ({ error: messageOf(e) })),
    machineAct: (context, id, action) => client.machineAct(context, id, action).catch((e: unknown) => ({ error: messageOf(e) })),
    explorerSources: context => client.explorerSources(context).catch(sourceError),
    explorerList: (source, paths) => client.explorerList(source, paths).catch(sourceError),
    explorerRead: (source, path, consent) => client.explorerRead(source, path, consent).catch(sourceError),
    explorerFind: (source, query) => client.explorerFind(source, query).catch(sourceError),
    explorerWrite: (source, path, text, sha256, consent) => client.explorerWrite(source, path, text, sha256, consent).catch(sourceError),
    explorerMake: (source, path, kind, consent) => client.explorerMake(source, path, kind, consent).catch(sourceError),
    explorerMove: (source, path, to, consent) => client.explorerMove(source, path, to, consent).catch(sourceError),
    explorerDrop: (source, path, forever) => client.explorerDrop(source, path, forever).catch(sourceError),
    explorerWatch: (source, paths) => client.explorerWatch(source, paths).catch(() => 0),
    gitRepos: source => client.gitRepos(source).catch(sourceError),
    gitStatus: (source, repo) => client.gitStatus(source, repo).catch(sourceError),
    gitDiff: (source, repo, path, base, consent, o) => client.gitDiff(source, repo, path, base, consent, o).catch(sourceError),
    gitLog: (source, repo, o) => client.gitLog(source, repo, o).catch(sourceError),
    gitCommit: (source, repo, revision) => client.gitCommit(source, repo, revision).catch(sourceError),
    gitBranches: (source, repo) => client.gitBranches(source, repo).catch(sourceError),
    gitCompare: (source, repo, from, to) => client.gitCompare(source, repo, from, to).catch(sourceError),
    gitBlame: (source, repo, path, consent) => client.gitBlame(source, repo, path, consent).catch(sourceError),
    gitFile: (source, repo, path, revision, consent) => client.gitFile(source, repo, path, revision, consent).catch(sourceError),
    gitCreate: source => client.gitCreate(source).catch(sourceError),
    gitDrop: (source, agreed) => client.gitDrop(source, agreed).catch(sourceError),
    gitAct: (source, repo, op, fields) => client.gitAct(source, repo, op, fields).catch(sourceError),
    gitRemotes: (source, repo) => client.gitRemotes(source, repo).catch(sourceError),
    gitAccesses: source => client.gitAccesses(source).catch(sourceError),
    gitAccess: (source, url, kind, name, user) => client.gitAccess(source, url, kind, name, user).catch(sourceError),
    gitAuthor: set => client.gitAuthor(set).catch(sourceError),
    machines: context => client.machines(context).catch((e: unknown) => ({ error: messageOf(e) })),
    browserTabs: context => client.browserTabs(context).catch((e: unknown) => ({ error: messageOf(e) })),
    browserShot: (context, profile, id, small) => client.browserShot(context, profile, id, small).catch((e: unknown) => ({ error: messageOf(e) })),
    browserTabAct: (context, id, action) => client.browserTabAct(context, id, action).catch((e: unknown) => ({ error: messageOf(e) })),
    browserFrame: (at, panel, control, after, hash, wait) => client.browserFrame(at, panel, control, after, hash, wait)
      .catch((e: unknown) => ({ error: messageOf(e), gone: e instanceof RpcError && e.code === RPC_NOT_FOUND })),
    browserInput: (at, events) => client.browserInput(at, events).catch(undone),
    browserGo: (at, op, url) => client.browserGo(at, op, url).catch(undone),
    browserWindow: (at, op, n) => client.browserWindow(at, op, n).catch(undone),
    browserAnswer: (at, asked, answer) => client.browserAnswer(at, asked, answer).catch(undone),
    browserCopy: (at, cut) => client.browserCopy(at, cut).catch((e: unknown) => ({ ...undone(e), copied: '' })),
    async browserFiles(at, asked, files, sent, signal) {
      const put = options.putFile;
      const total = files.reduce((n, f) => n + f.size, 0);
      let done = 0;
      try {
        for (const [i, f] of files.entries()) {
          const path = await client.browserUpload(at, asked, f.name, f.size, i < files.length - 1);
          const went = put !== undefined && !signal.aborted && await put(path, { name: f.name, size: f.size, type: 'application/octet-stream', blob: f }, n => sent(total === 0 ? 1 : (done + Math.min(n, f.size)) / total), signal);
          if (!went) {
            return { ok: false, text: signal.aborted ? '' : fill('notUploaded', { name: f.name }) };
          }
          done += f.size;
        }
        return { ok: true, text: '' };
      } catch (e) {
        return undone(e);
      }
    },
    subagentAct: (id, action, position, text) => client.subagentAct(id, action, position, text).catch((e: unknown) => ({ error: messageOf(e) })),
    modelCatalog: (category, query) => client.manageCatalog(category, query).catch(() => []),
    settings: () => client.settings().catch((e: unknown) => ({ error: messageOf(e) })),
    machineCode: (os, arch) => client.machineCode(os, arch).catch((e: unknown) => ({ error: messageOf(e) })),
    layout: (project, window = MAIN_WINDOW) => ask(async () => {
      const got = await client.layout(project, window);
      apply(s => layoutLoaded(s, AGENT, project, got.layout, got.version, got.dropped, window));
      return got;
    }),
    // spec: brief/client-app.md#окна-приложения (main repository)
    windows: () => (has('windows') ? ask(async () => {
      const items = await client.windows();
      apply(s => windowsLoaded(s, AGENT, items));
      return items;
    }) : Promise.resolve(null)),
    putWindow: (window) => {
      if (!has('windows')) {
        return Promise.resolve(null);
      }
      apply(s => windowKept(s, AGENT, window));
      return client.putWindow(window).catch(() => null);
    },
    removeWindow: (id) => {
      if (!has('windows')) {
        return Promise.resolve(false);
      }
      apply(s => windowRemoved(s, AGENT, id));
      return client.removeWindow(id).catch(() => false);
    },
    async dictate(sound, type, model) {
      const put = options.putFile;
      const me = agent.value.member;
      if (put === undefined || me === null || !has('dictation')) {
        error.value = t('unavailable');
        return null;
      }
      const file: Attachment = { name: 'dictation.' + (type.includes('wav') ? 'wav' : type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'), size: sound.size, type, blob: sound };
      return ask(async () => {
        const ticket = await client.upload(personalChat(me.id), file.name, file.size, type, undefined, true);
        if (!(await put(ticket.url, file))) {
          throw new Error(t('unavailable'));
        }
        return client.speechText(ticket.file, model);
      });
    },
    refreshFeatures,
    async dictationModels() {
      if (!has('dictation.models')) {
        return null;
      }
      return decodeModels(await client.speechModels().catch(() => null));
    },
    async openSpeechStream(model) {
      if (model === undefined && !has('dictation.stream')) {
        return null;
      }
      // a stream that fails falls back to the whole recording: quietly, the person sees no error of it
      const id = await client.speechStreamOpen(model).catch(() => null);
      if (id === null) {
        return null;
      }
      return {
        send: (pcm: string) => client.speechStreamAudio(id, pcm).catch(() => null),
        close: () => client.speechStreamClose(id).catch(() => null),
        cancel: () => {
          client.speechStreamCancel(id).catch(() => undefined);
        },
      };
    },
    conversationModel: () => (has('conversation') ? client.conversationModel().catch(() => null) : Promise.resolve(null)),
    async speechVoices() {
      if (!has('conversation.voice')) {
        return null;
      }
      const got = await client.speechVoices().catch(() => null) as { models?: unknown } | null;
      if (got === null || !Array.isArray(got.models)) {
        return null;
      }
      return got.models.flatMap((m: unknown) => {
        const o = m as { id?: unknown; title?: unknown } | null;
        return typeof o?.id === 'string' && MODEL_REF.test(o.id) && typeof o.title === 'string' ? [{ id: o.id, title: o.title.slice(0, 200) }] : [];
      }).slice(0, 40);
    },
    async openConversation(chat, options = {}) {
      if (!has('conversation')) {
        return null;
      }
      // spec: brief/client-app.md#голос-в-настройках-клиента (main repository) — the voices only where the agent tells them
      const speakers = options.speakers === false && has('conversation.speakers') ? false : undefined;
      const id = await client.conversationOpen(chat, speakers).catch((e: unknown) => {
        error.value = messageOf(e);
        return null;
      });
      if (id === null) {
        return null;
      }
      return {
        send: (pcm: string) => client.conversationAudio(id, pcm).catch(() => null),
        close: () => client.conversationClose(id).catch(() => undefined),
        speak: (text: string) => (has('conversation.voice') ? client.conversationSpeak(id, text, options.voice).catch(() => null) : Promise.resolve(null)),
      };
    },
    sidebarNodes: () => (has('sidebar') ? ask(async () => {
      const got = await client.sidebarNodes();
      apply(s => sidebarLoaded(s, AGENT, got.version));
      return got;
    }) : Promise.resolve(null)),
    putSidebarNodes: (nodes) => (has('sidebar') ? ask(async () => {
      const version = await client.putSidebarNodes(nodes);
      apply(s => sidebarLoaded(s, AGENT, version));
      return version;
    }) : Promise.resolve(null)),
    putLayout: (project, layout, window = MAIN_WINDOW) => ask(async () => {
      const version = await client.putLayout(project, layout, window);
      apply(s => layoutLoaded(s, AGENT, project, layout, version, [], window));
      return version;
    }),
    commands() {
      if (commandLang !== currentLang()) {
        // the descriptions come in the language of the interface
        commandList = null;
        commandLang = currentLang();
      }
      commandList ??= client.commands().catch(() => {
        commandList = null;
        return [];
      });
      return commandList;
    },
  };
}

export { personalChat };
