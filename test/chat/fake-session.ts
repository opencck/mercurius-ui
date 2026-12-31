import type { AgentSection, AppWindowRecord, ManageRead, ModelsBoard, ProjectPage, Setting } from '../../src/protocol/index.js';
import { sampleBoard, sampleManage, samplePage, sampleSettings } from '../../stories/manage-sample.js';
import { vi } from 'vitest';
import { computed, ref, shallowRef, type ComputedRef, type ShallowRef } from 'vue';
import type { Session } from '../../src/app/session.js';
import type { ChatContexts, ChatInfo, ChatSettings, ChatItem, ChatMessage, ChatModels, Project, RunSteps, StepDetail } from '../../src/protocol/index.js';
import {
  agentAdded, chatsLoaded, emptyState, eventReceived, helloReceived, newAgent, own, pageReceived, projectsLoaded, type AgentState, type ClientState,
} from '../../src/state/index.js';

export const chat = (id: string, over: Partial<ChatItem> = {}): ChatItem => ({
  id, kind: 'private', project: null, title: id, mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null,
  pinned: false, unread: 0, ...over,
});

export const message = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id, author: 'bot', member: null, name: 'Mercurius', text: 'text ' + id, replyTo: null, buttons: [], files: [], at: null, editedAt: null, ...over,
});

type Calls = ReturnType<typeof makeCalls>;
export type Fake = Session & { calls: Calls; set(change: (s: ClientState) => ClientState): void };

/** A session over a fixed state: every action is a spy that answers as the server would by default. */
export function fakeSession(o: { chats?: ChatItem[]; projects?: Project[]; features?: string[]; pages?: Record<string, ChatMessage[]>; canAttach?: boolean; manage?: AgentSection[] } = {}): Fake {
  let s = agentAdded(emptyState(), newAgent('main', 'https://a.example'));
  s = helloReceived(s, 'main', { protocol: 1, epoch: 'e', member: { id: 5, name: 'Ann' }, messengers: ['telegram'], limits: { text: 100, files: 2, page: 100, chats: 10 }, rights: { agentOwner: true }, features: o.features ?? ['marks', 'members', 'project', 'info', 'manage'], manage: o.manage ?? ['skills', 'mcp', 'settings', 'members', 'keys'] });
  s = { ...s, agents: { ...s.agents, main: { ...s.agents.main!, connection: 'online' } } };
  s = projectsLoaded(s, 'main', o.projects ?? []);
  s = chatsLoaded(s, 'main', o.chats ?? []);
  for (const [c, items] of Object.entries(o.pages ?? {})) {
    s = pageReceived(s, 'main', c, { items, next: null }, false);
  }
  const state = shallowRef(s);
  const agent = computed(() => own(state.value.agents, 'main')!);
  const calls = makeCalls();
  return finish(state, agent, o, calls);
}

function makeCalls() {
  const ok = () => vi.fn(() => Promise.resolve(true));
  return {
    open: vi.fn(() => Promise.resolve()),
    close: vi.fn(),
    seen: vi.fn(),
    older: vi.fn(() => Promise.resolve()),
    newer: vi.fn(() => Promise.resolve()),
    latest: vi.fn(() => Promise.resolve()),
    around: vi.fn(() => Promise.resolve(false)),
    send: vi.fn((_chat: string, _text: string, _opts?: object) => true),
    stopRun: vi.fn(() => Promise.resolve()),
    createChat: vi.fn((kind: string, title: string, project: number | null) => Promise.resolve(chat('ws:c99', { title, project, kind: kind as 'private' }))),
    renameChat: ok(),
    archiveChat: ok(),
    deleteChat: ok(),
    deleteChats: vi.fn((chats: string[]) => Promise.resolve({ deleted: chats, refused: [] as string[] })),
    pinChat: ok(),
    joinChat: ok(),
    leaveChat: ok(),
    shareChat: ok(),
    inviteToChat: ok(),
    setMentionOnly: ok(),
    setMirror: ok(),
    members: vi.fn(() => Promise.resolve([{ id: 5, name: 'Ann', creator: true }])),
    project: vi.fn((id: number) => Promise.resolve({ id, name: 'Site', goal: 'Ship it', status: 'active', access: 'own', owner: { id: 5, name: 'Ann' }, members: [{ id: 5, name: 'Ann', level: 'own' }, { id: 7, name: 'Bob', level: 'write' }] })),
    projectFiles: vi.fn(() => Promise.resolve({ path: '', items: [{ name: 'docs', dir: true, size: 0, modified: null }, { name: 'a.md', dir: false, size: 2048, modified: null }] })),
    forgetInfo: vi.fn(),
    chatSettings: vi.fn((_chat: string) => Promise.resolve<ChatSettings | null>({})),
    suggestModels: vi.fn(() => Promise.resolve<string[]>([])),
    look: vi.fn(),
    suggest: vi.fn((_chat: string, _model?: string | null) => Promise.resolve<string | null>('Yes, go on')),
    chatInfo: vi.fn(() => Promise.resolve<ChatInfo | null>({ project: null, model: 'model-x', effort: 'high', usage: '$0.10', context: { used: 60000, limit: 100000 }, choice: null })),
    stepDetail: vi.fn((_chat: string, _step: number) => Promise.resolve<StepDetail | null>(null)),
    runSteps: vi.fn((_run: number) => Promise.resolve<RunSteps | null>(null)),
    runStep: vi.fn((_run: number, _step: number) => Promise.resolve<StepDetail | null>(null)),
    chatModels: vi.fn((_chat: string) => Promise.resolve<ChatModels | null>({ items: [{ model: 'a:main', roles: ['main'] }, { model: 'a:strong', roles: ['main', 'strong'] }], choice: null, efforts: ['low', 'high'], effort: null, categories: [] })),
    setChatModel: vi.fn((_chat: string, _model: string | null, _category?: string) => Promise.resolve(true)),
    setChatEffort: vi.fn((_chat: string, _effort: string | null) => Promise.resolve(true)),
    chatContexts: vi.fn((_chat: string) => Promise.resolve<ChatContexts | null>({ items: [{ id: 'personal', kind: 'personal', project: null, title: 'personal context' }], current: 'personal' })),
    setChatContext: vi.fn((_chat: string, _context: string) => Promise.resolve(true)),
    commands: vi.fn(() => Promise.resolve([{ name: '/new', args: '', about: 'A new conversation' }, { name: '/model', args: '[name]', about: 'The model' }])),
    refreshChats: vi.fn(() => Promise.resolve()),
    refreshProjects: vi.fn(() => Promise.resolve()),
    retry: vi.fn(),
    drop: vi.fn(),
    withdraw: vi.fn((_chat: string, _messages: string[]) => Promise.resolve<import('../../src/protocol/index.js').Withdrawn[] | null>([])),
    unqueue: vi.fn((_chat: string) => [] as { text: string; replyTo: string | null; quote: string | null }[]),
    press: vi.fn(() => Promise.resolve()),
    layout: vi.fn((_project: number | null, _window?: string) => Promise.resolve<{ layout: Record<string, unknown>; version: number; dropped: string[] } | null>({ layout: {}, version: 0, dropped: [] })),
    windows: vi.fn(() => Promise.resolve<AppWindowRecord[] | null>(null)),
    putWindow: vi.fn((w: AppWindowRecord) => Promise.resolve<AppWindowRecord | null>(w)),
    removeWindow: vi.fn((_id: string) => Promise.resolve(true)),
    dictate: vi.fn((_sound: Blob, _type: string) => Promise.resolve<string | null>('dictated words')),
    openSpeechStream: vi.fn(() => Promise.resolve(null)),
    openConversation: vi.fn((_chat: string, _options?: { speakers?: boolean; voice?: string }) => Promise.resolve(null)),
    speechVoices: vi.fn(() => Promise.resolve<{ id: string; title: string }[] | null>(null)),
    conversationModel: vi.fn(() => Promise.resolve<string | null>(null)),
    dictationModels: vi.fn(() => Promise.resolve(null)),
    refreshFeatures: vi.fn(() => Promise.resolve()),
    sidebarNodes: vi.fn(() => Promise.resolve<{ nodes: Record<string, boolean>; version: number } | null>(null)),
    putSidebarNodes: vi.fn((_nodes: Record<string, boolean>) => Promise.resolve<number | null>(null)),
    putLayout: vi.fn((_project: number | null, _layout: Record<string, unknown>, _window?: string) => Promise.resolve<number | null>(1)),
    manage: vi.fn((what: ManageRead) => Promise.resolve(sampleManage(what))),
    turnSkill: vi.fn((_p: number | null, _name: string, _on: boolean) => Promise.resolve<string | null>(null)),
    skill: vi.fn((_p: number | null, _name: string, file: string | null) => Promise.resolve<import('../../src/protocol/index.js').SkillPage | { error: string }>(file === null
      ? { text: '# Deploy\n\nRun it.', header: 'compatibility: python3', files: ['assets/a.png', 'references/a/deep.md', 'scripts/run.sh'], size: 9, binary: false }
      : { text: file.endsWith('.png') ? '' : 'echo ' + file, header: '', files: [], size: 5, binary: file.endsWith('.png') })),
    manageModels: vi.fn(() => Promise.resolve<ModelsBoard | { error: string }>(sampleBoard)),
    projectPage: vi.fn((_p: number) => Promise.resolve<ProjectPage | { error: string }>(samplePage)),
    projectEdit: vi.fn((_p: number, _a: string, _x: Record<string, string | number>) => Promise.resolve<{ ok: boolean; text: string } | { error: string }>({ ok: true, text: 'done' })),
    createProject: vi.fn((name: string) => Promise.resolve<import('../../src/protocol/index.js').ProjectMade | { error: string }>({ ok: true, text: '', project: { id: 9, name, goal: '', status: 'active', access: 'own' } })),
    deleteProject: vi.fn((_p: number, _name: string) => Promise.resolve<import('../../src/protocol/index.js').ProjectMade | { error: string }>({ ok: true, text: 'done' })),
    showProject: vi.fn((_p: number | null) => undefined),
    jobContexts: vi.fn(() => Promise.resolve<import('../../src/protocol/index.js').JobContext[] | { error: string }>([{ id: 'member:1', title: 'Личное' }])),
    jobs: vi.fn((context: string) => Promise.resolve<{ context: string; items: import('../../src/protocol/index.js').JobRow[] } | { error: string }>({ context, items: [] })),
    jobAct: vi.fn((_id: number, _a: string) => Promise.resolve<{ ok: boolean; text: string } | { error: string }>({ ok: true, text: 'done' })),
    jobRuns: vi.fn((_id: number) => Promise.resolve<import('../../src/protocol/index.js').JobRunRow[] | { error: string }>([])),
    daemons: vi.fn((context: string) => Promise.resolve<{ context: string; items: import('../../src/protocol/index.js').DaemonRow[] } | { error: string }>({ context, items: [] })),
    daemonAct: vi.fn((_id: number, _a: string) => Promise.resolve<{ ok: boolean; text: string } | { error: string }>({ ok: true, text: 'done' })),
    daemonLog: vi.fn((_id: number) => Promise.resolve<string | { error: string }>('')),
    browserTabs: vi.fn((context: string) => Promise.resolve<{ context: string; items: import('../../src/protocol/index.js').BrowserTabRow[]; note: string } | { error: string }>({ context, items: [], note: '' })),
    browserShot: vi.fn((_c: string, _p: string, _id: string, _s: boolean) => Promise.resolve<{ jpeg: string | null; url: string } | { error: string }>({ jpeg: '/9j/4AAQ', url: '' })),
    browserTabAct: vi.fn((_c: string, _id: string, _a: string) => Promise.resolve<{ ok: boolean; text: string } | { error: string }>({ ok: true, text: 'done' })),
    browserFrame: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _panel: string, _control: boolean, _after: number, _hash: string, _wait: number) => new Promise<import('../../src/protocol/index.js').BrowserFrame | { error: string; gone: boolean }>(() => undefined)),
    browserInput: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _events: import('../../src/protocol/index.js').BrowserEvent[]) => Promise.resolve({ ok: true, text: '' })),
    browserGo: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _op: string, _url?: string) => Promise.resolve({ ok: true, text: '' })),
    browserWindow: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _op: string, _n: number) => Promise.resolve({ ok: true, text: '' })),
    browserAnswer: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _ask: string, _answer: import('../../src/protocol/index.js').BrowserAnswer) => Promise.resolve({ ok: true, text: '' })),
    browserCopy: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _cut: boolean) => Promise.resolve({ ok: true, text: '', copied: '' })),
    browserFiles: vi.fn((_at: import('../../src/protocol/index.js').BrowserAt, _ask: string, _files: File[], _sent: (part: number) => void, _signal: AbortSignal) => Promise.resolve({ ok: true, text: '' })),
    subagents: vi.fn((context: string) => Promise.resolve<{ context: string; items: import('../../src/protocol/index.js').SubagentRow[] } | { error: string }>({ context, items: [] })),
    machineDisplays: vi.fn(() => Promise.resolve<{ displays: import('../../src/protocol/index.js').MachineDisplay[] } | { error: string }>({ displays: [] })),
    machineWatchOpen: vi.fn(() => Promise.resolve<import('../../src/protocol/index.js').WatchOpen | { error: string }>({ state: 'asked' })),
    machineWatchNext: vi.fn(() => Promise.resolve<import('../../src/protocol/index.js').WatchNext | { error: string }>({ ended: 'time' })),
    machineWatchClose: vi.fn(() => Promise.resolve<{ ok: true } | { error: string }>({ ok: true })),
    machineWatcherForget: vi.fn(() => Promise.resolve<{ ok: true } | { error: string }>({ ok: true })),
    machineAct: vi.fn(() => Promise.resolve<{ ok: true } | { error: string }>({ ok: true })),
    explorerSources: vi.fn((context: string) => Promise.resolve<import('../../src/protocol/index.js').SourceRow[] | { error: string }>([{ id: 'sandbox:' + context, kind: 'sandbox', online: true }])),
    explorerList: vi.fn((_source: string, paths: string[]) => Promise.resolve<import('../../src/protocol/index.js').SourceFolder[] | { error: string }>(paths.map(path => ({ path, state: 'ready', repo: false, more: 0, items: path === ''
      ? [{ name: 'src', kind: 'folder', size: 0, modified: 1, repo: false, secret: false }, { name: 'a.md', kind: 'file', size: 12, modified: 1, repo: false, secret: false }, { name: '.env', kind: 'file', size: 5, modified: 1, repo: false, secret: true }]
      : [{ name: 'App.php', kind: 'file', size: 9, modified: 1, repo: false, secret: false }] })))),
    explorerRead: vi.fn((_source: string, path: string, consent = false) => Promise.resolve<import('../../src/protocol/index.js').SourceFile | { error: string }>(path === '.env' && !consent
      ? { path, size: 5, modified: 1, kind: 'unknown', secret: true, consent: true, url: null }
      : { path, size: 12, modified: 1, kind: 'text', secret: path === '.env', consent: false, url: '/api/app/files/' + 'x'.repeat(32) })),
    explorerFind: vi.fn((_source: string, _query: string) => Promise.resolve<import('../../src/protocol/index.js').SourceFound | { error: string }>({ items: [{ path: 'src/App.php', kind: 'file', secret: false }], more: false })),
    explorerWrite: vi.fn((_source: string, _path: string, _text: string, _sha256: string, _consent = false) => Promise.resolve<import('../../src/protocol/index.js').SourceEdited | { error: string }>({ state: 'done', sha256: 'b'.repeat(64) })),
    explorerMake: vi.fn((_source: string, _path: string, _kind: 'file' | 'folder', _consent = false) => Promise.resolve<import('../../src/protocol/index.js').SourceEdited | { error: string }>({ state: 'done', sha256: '' })),
    explorerMove: vi.fn((_source: string, _path: string, _to: string, _consent = false) => Promise.resolve<import('../../src/protocol/index.js').SourceEdited | { error: string }>({ state: 'done', sha256: '' })),
    explorerDrop: vi.fn((_source: string, _path: string, _forever = false) => Promise.resolve<import('../../src/protocol/index.js').SourceEdited | { error: string }>({ state: 'done', sha256: '' })),
    explorerWatch: vi.fn((_source: string, _paths: string[]) => Promise.resolve(90)),
    gitRepos: vi.fn((_source: string) => Promise.resolve<import('../../src/protocol/index.js').GitRepos | { error: string }>({ items: [], off: false, make: false })),
    gitStatus: vi.fn((_source: string, _repo: string) => Promise.resolve<import('../../src/protocol/index.js').GitStatus | { error: string }>({ branch: 'master', head: 'abc', upstream: '', ahead: 0, behind: 0, items: [], ignored: [], snapshots: [], more: false, staged: '' })),
    gitDiff: vi.fn((_source: string, _repo: string, _path: string, _base: string, _consent = false, _o: { revision?: string; from?: string } = {}) => Promise.resolve<import('../../src/protocol/index.js').GitDiff | { error: string }>({ consent: false, state: 'same', patch: '', binary: false, cut: false })),
    gitLog: vi.fn((_source: string, _repo: string, _o: import('../../src/protocol/index.js').GitLogWish) => Promise.resolve<import('../../src/protocol/index.js').GitLog | { error: string }>({ from: '', more: false, late: false, items: [] })),
    gitBranches: vi.fn((_source: string, _repo: string) => Promise.resolve<import('../../src/protocol/index.js').GitBranches | { error: string }>({ items: [], more: false })),
    gitCompare: vi.fn((_source: string, _repo: string, _from: string, _to: string) => Promise.resolve<import('../../src/protocol/index.js').GitCompare | { error: string }>({ error: 'none' })),
    gitBlame: vi.fn((_source: string, _repo: string, _path: string, _consent = false) => Promise.resolve<import('../../src/protocol/index.js').GitBlame | { error: string }>({ error: 'none' })),
    gitCommit: vi.fn((_source: string, _repo: string, _revision: string) => Promise.resolve<import('../../src/protocol/index.js').GitCommit | { error: string }>({ error: 'none' })),
    gitFile: vi.fn((_source: string, _repo: string, _path: string, _revision: string, _consent = false) => Promise.resolve<import('../../src/protocol/index.js').GitOldFile | { error: string }>({ error: 'none' })),
    gitCreate: vi.fn((_source: string) => Promise.resolve<import('../../src/protocol/index.js').GitDeed | { error: string }>({ state: 'done', commits: 0, remotes: 0 })),
    gitAct: vi.fn((_source: string, _repo: string, _op: import('../../src/protocol/index.js').GitOp, _fields: Record<string, unknown> = {}) => Promise.resolve<import('../../src/protocol/index.js').GitActed | { error: string }>({ state: 'done', text: '', skipped: [] })),
    gitRemotes: vi.fn((_source: string, _repo: string) => Promise.resolve<import('../../src/protocol/index.js').GitRemotes | { error: string }>({ items: [], own: false })),
    gitAccesses: vi.fn((_source: string) => Promise.resolve<import('../../src/protocol/index.js').GitAccesses | { error: string }>({ secrets: [], keys: [] })),
    gitAccess: vi.fn((_source: string, _url: string, _kind: 'secret' | 'key', _name: string, _user: string) => Promise.resolve<import('../../src/protocol/index.js').GitActed | { error: string }>({ state: 'done', text: '', skipped: [] })),
    gitAuthor: vi.fn((set?: import('../../src/protocol/index.js').GitAuthor) => Promise.resolve<import('../../src/protocol/index.js').GitAuthor | { error: string }>(set ?? { name: '', mail: '' })),
    gitDrop: vi.fn((_source: string, _agreed = false) => Promise.resolve<import('../../src/protocol/index.js').GitDeed | { error: string }>({ state: 'done', commits: 0, remotes: 0 })),
    machines: vi.fn((context: string) => Promise.resolve<{ context: string; items: import('../../src/protocol/index.js').MachineRow[] } | { error: string }>({ context, items: [] })),
    subagentAct: vi.fn((_id: number, _a: string, _p?: number, _t?: string) => Promise.resolve<{ ok: boolean; text: string } | { error: string }>({ ok: true, text: 'done' })),
    modelCatalog: vi.fn((_category: string, _query: string) => Promise.resolve([{ id: 'openrouter:acme/eye', detail: '32K' }])),
    settings: vi.fn(() => Promise.resolve<Setting[] | { error: string }>(sampleSettings)),
    machineCode: vi.fn(() => Promise.resolve({ code: 'c0de', server: 'https://a.example', serverKey: 'SHA256:' + 'a'.repeat(64), expires: 1765454400 })),
  };
}

function finish(state: ShallowRef<ClientState>, agent: ComputedRef<AgentState>, o: { canAttach?: boolean }, calls: Calls): Fake {
  return {
    state,
    agent,
    error: ref(''),
    active: ref(null),
    canAttach: o.canAttach ?? true,
    start: vi.fn(),
    usePolicy: vi.fn(),
    stop: vi.fn(),
    fileUrl: vi.fn(() => Promise.resolve('/api/app/files/x')),
    streamUrl: vi.fn(() => Promise.resolve(null)),
    maxUpload: computed(() => agent.value.limits?.upload ?? 20_000_000),
    uploading: shallowRef({}),
    cancelUpload: vi.fn(),
    has: (f: string) => agent.value.features.includes(f),
    ...calls,
    calls,
    set(change: (s: ClientState) => ClientState) {
      state.value = change(state.value);
    },
  };
}

export const status = (c: string, value: string) => (s: ClientState) => eventReceived(s, 'main', { chat: c, seq: 1, type: 'status', status: value });
