import { sampleBoard, sampleManage, samplePage, sampleSettings } from './manage-sample.js';
import { computed, ref, shallowRef } from 'vue';
import type { Session } from '../src/app/session.js';
import type { ChatItem, ChatMessage } from '../src/protocol/index.js';
import { agentAdded, chatsLoaded, emptyState, eventReceived, helloReceived, newAgent, own, pageReceived, projectsLoaded } from '../src/state/index.js';

// A session for the stories: a fixed agent with projects, chats and a conversation; actions do nothing.
const chat = (id: string, over: Partial<ChatItem>): ChatItem => ({
  id, kind: 'private', project: null, title: id, mentionOnly: false, archived: false, lastMessageAt: null, canWrite: true, messenger: null, pinned: false, unread: 0, ...over,
});
const msg = (id: string, over: Partial<ChatMessage>): ChatMessage => ({
  id, author: 'bot', member: null, name: 'Mercurius', text: '', replyTo: null, buttons: [], files: [], at: null, editedAt: null, ...over,
});

/** The jobs of a context as the server shows them: one that runs, one that waits for an answer. */
const sampleJobs: import('../src/protocol/index.js').JobRow[] = [
  { id: 15, title: 'Replies on hh', schedule: 'every 30 min', state: 'waiting', next: null, zone: 'Europe/Moscow', runs: 42, result: 'Sent 2 replies, a captcha stopped the third.', place: '', check: 'node scripts/new-replies.js', tokens: 100000, filter: null, question: { id: 3, text: 'What is on the picture of the captcha?', until: '2026-12-21T19:00:00+03:00' }, actions: ['pause', 'unask', 'cancel'], mode: 'model', onChange: false, day: { runs: 42, model: 6, tokens: 812000, share: 12 }, held: { count: 2, reason: 'quiet' } },
  { id: 16, title: 'Evening report', schedule: 'every day at 21:00', state: 'active', next: '2026-12-21T21:00:00+03:00', zone: 'Europe/Moscow', runs: 3, result: 'Replies today: 5.', place: '', check: null, tokens: null, filter: null, question: null, actions: ['pause', 'run_now', 'cancel'], mode: 'report', onChange: true, day: null, held: null },
];

export function storySession(o: { working?: boolean; offline?: boolean; empty?: boolean; long?: boolean; items?: ChatMessage[] } = {}): Session {
  let s = agentAdded(emptyState(), newAgent('main', 'https://agent.example'));
  s = helloReceived(s, 'main', { protocol: 1, epoch: 'e', member: { id: 1, name: 'Ann' }, messengers: ['telegram', 'slack'], limits: { text: 65536, files: 10, page: 100, chats: 500 }, rights: { agentOwner: true }, features: ['marks', 'members', 'project', 'info', 'manage', 'explorer', 'jobs'], manage: ['skills', 'mcp', 'settings', 'members', 'keys'] });
  s = { ...s, agents: { ...s.agents, main: { ...s.agents.main!, connection: o.offline === true ? 'offline' : 'online' } } };
  s = projectsLoaded(s, 'main', [
    { id: 1, name: 'Site', goal: 'Build and run the company site', status: 'active', access: 'own' },
    { id: 2, name: 'Research', goal: 'Collect sources on agents', status: 'active', access: 'read' },
  ]);
  if (o.empty !== true) {
    s = chatsLoaded(s, 'main', [
      chat('ws:c1', { title: 'Ideas', pinned: true, lastMessageAt: '2026-12-11T09:00:00Z' }),
      chat('ws:c2', { title: 'Release plan', kind: 'shared', project: 1, unread: 3, lastMessageAt: '2026-12-11T08:00:00Z' }),
      chat('telegram:-100', { title: 'Site team', kind: 'place', messenger: 'telegram', project: 1 }),
      chat('slack:slack:C1', { title: '#research', kind: 'place', messenger: 'slack', project: 2, canWrite: false }),
      chat('ws:c3', { title: 'Old notes', archived: true }),
    ]);
    s = pageReceived(s, 'main', 'ws:p1', {
      items: [
        msg('m1', { author: 'person', member: 1, name: 'Ann', text: 'Deploy the site, please.' }),
        msg('m2', { text: 'I will run `docker compose up -d` on the server.\n\n- build\n- restart\n\nAllow?', buttons: [[{ text: 'Allow', data: 'ap:1:a' }, { text: 'Deny', data: 'ap:1:d' }]] }),
        msg('m3', { author: 'person', member: 1, name: 'Ann', text: 'And check the logs after.', replyTo: 'm2' }),
        msg('m4', { text: '<img src=x onerror=alert(1)> stays text, and [a link](https://example.org) asks first.' }),
      ],
      next: 5,
    }, false);
  }
  if (o.long === true) {
    const items = Array.from({ length: 3000 }, (_, i) => msg('l' + String(i), i % 3 === 0
      ? { author: 'person', member: 1, name: 'Ann', text: 'Question ' + String(i) }
      : { text: 'Answer ' + String(i) + (i % 5 === 0 ? '\n\n```\ncode line\nsecond line\n```' : '') }));
    s = pageReceived(s, 'main', 'ws:p1', { items, next: null }, false);
  }
  if (o.items !== undefined) {
    s = pageReceived(s, 'main', 'ws:p1', { items: o.items, next: null }, false);
  }
  if (o.working === true) {
    s = eventReceived(s, 'main', { chat: 'ws:p1', seq: 1, type: 'stream.start', stream: 's1', text: 'Checking the logs' });
    s = eventReceived(s, 'main', { chat: 'ws:p1', seq: 2, type: 'stream.step', stream: 's1', step: 't1', title: 'terminal(docker compose logs --tail=50)', state: 'running' });
  }
  const state = shallowRef(s);
  const agent = computed(() => own(state.value.agents, 'main')!);
  const nothing = () => Promise.resolve(true);
  return {
    look: () => undefined,
    suggestModels: () => Promise.resolve([]),
    withdraw: () => Promise.resolve([]), unqueue: () => [], stepDetail: () => Promise.resolve(null),
    state, agent, error: ref(''), active: ref(null), canAttach: true,
    start() {}, usePolicy() {}, stop() {}, open: () => Promise.resolve(), close() {}, seen() {}, older: () => Promise.resolve(), newer: () => Promise.resolve(), latest: () => Promise.resolve(), around: () => Promise.resolve(false),
    send: () => true, retry() {}, drop() {}, stopRun: () => Promise.resolve(), press: () => Promise.resolve(),
    refreshChats: () => Promise.resolve(), refreshProjects: () => Promise.resolve(), fileUrl: () => Promise.resolve('/x'),
    streamUrl: () => Promise.resolve(null), maxUpload: computed(() => 20_000_000), uploading: shallowRef({}), cancelUpload: () => undefined,
    has: () => true,
    createChat: () => Promise.resolve(null), renameChat: nothing, archiveChat: nothing, deleteChat: nothing, deleteChats: (chats: string[]) => Promise.resolve({ deleted: chats, refused: [] }), pinChat: nothing,
    joinChat: nothing, leaveChat: nothing, shareChat: nothing, inviteToChat: nothing, setMentionOnly: nothing, setMirror: nothing,
    manage: what => Promise.resolve(sampleManage(what)), turnSkill: () => Promise.resolve(null), skill: (_p, name, file) => Promise.resolve({ text: file === null ? `# ${name}\n\nRun \`scripts/office/pack.py\` with the document.\n\n- read references/forms.md first` : `# ${file}`, header: 'compatibility: python3', files: ['references/forms.md', 'scripts/office/pack.py'], size: 10, binary: false }), manageModels: () => Promise.resolve(sampleBoard), projectPage: () => Promise.resolve(samplePage), projectEdit: () => Promise.resolve({ ok: true, text: 'Saved.' }), createProject: () => Promise.resolve({ ok: true, text: '' }), deleteProject: () => Promise.resolve({ ok: true, text: '' }), showProject: () => undefined,
    jobContexts: () => Promise.resolve([{ id: 'member:1', title: 'Personal' }, { id: 'project:3', title: 'Job hunt' }]),
    jobs: (context: string) => Promise.resolve({ context, items: sampleJobs }),
    jobAct: () => Promise.resolve({ ok: true, text: 'Job #15 «Replies» paused.' }),
    daemons: (context: string) => Promise.resolve({ context, items: [
      { id: 3, name: 'replies', command: 'node scripts/replies.js', state: 'running' as const, autostart: true, restart: 'always', failures: 0, ports: [47000], note: '', secrets: ['HH_TOKEN'], actions: ['stop' as const, 'restart' as const, 'delete' as const] },
      { id: 4, name: 'queue', command: 'python3 queue.py', state: 'failed' as const, autostart: true, restart: 'on-failure', failures: 3, ports: [], note: 'exit code 1 three times', secrets: [], actions: ['start' as const, 'delete' as const] },
    ] }),
    daemonAct: () => Promise.resolve({ ok: true, text: 'The daemon «replies» stopped.' }),
    subagents: (context: string) => Promise.resolve({ context, items: [
      { key: 'k1', turn: true, id: 0, status: 'running' as const, stopping: false, secondsLeft: 0, report: '', actions: [], parts: [
        { position: 1, goal: 'Read the reviews of the park', state: 'running', summary: '', tokens: 0, actions: [], run: 18 },
        { position: 2, goal: 'Compare the prices', state: 'waiting', summary: '', tokens: 0, actions: [], run: null },
      ] },
      { key: '12', turn: false, id: 12, status: 'running' as const, stopping: false, secondsLeft: 840, report: '', actions: ['stop' as const], parts: [
        { position: 1, goal: 'Find new vacancies on hh.ru', state: 'running', summary: '', tokens: 0, actions: ['stop_part' as const, 'steer' as const], run: 8 },
        { position: 2, goal: 'Draft the cover letters', state: 'done', summary: 'Three letters drafted.', tokens: 5400, actions: [], run: 9 },
      ] },
    ] }),
    browserTabs: (context: string) => Promise.resolve({ context, note: '', items: [
      { who: 'Vacancies', profile: 'main', watch: true, steps: [
        { op: 'navigate', ago: 40, host: 'hh.ru', state: 'done' as const }, { op: 'type', ago: 12, host: 'hh.ru', state: 'done' as const }, { op: 'click', ago: 1, host: 'hh.ru', state: 'running' as const },
      ], id: 't1', name: 'main', holder: 'chat:41', handoff: false, idleMinutes: 3, url: 'https://hh.ru/search/vacancy', title: 'Vacancies', actions: ['close' as const, 'release' as const] },
      { who: 'Replies', profile: 'work', watch: false, steps: [{ op: 'navigate', ago: 2400, host: 'hh.ru', state: 'failed' as const }], id: 't2', name: 'login', holder: 'job:15', handoff: true, idleMinutes: 40, url: 'https://hh.ru/account/login', title: 'Sign in', actions: ['close' as const, 'release' as const] },
    ] }),
    browserShot: () => Promise.resolve({ jpeg: null, url: '' }),
    browserTabAct: () => Promise.resolve({ ok: true, text: 'The tab closed.' }),
    browserFrame: () => new Promise(() => undefined),
    browserInput: () => Promise.resolve({ ok: true, text: '' }), browserGo: () => Promise.resolve({ ok: true, text: '' }), browserWindow: () => Promise.resolve({ ok: true, text: '' }), browserAnswer: () => Promise.resolve({ ok: true, text: '' }), browserFiles: () => Promise.resolve({ ok: true, text: '' }),
    browserCopy: () => Promise.resolve({ ok: true, text: '', copied: '' }),
    machineAct: () => Promise.resolve({ ok: true as const }),
    machineDisplays: () => Promise.resolve({ displays: [{ n: 1, w: 1920, h: 1080, primary: true }, { n: 2, w: 1280, h: 1024, primary: false }] }),
    machineWatchOpen: () => Promise.resolve({ state: 'asked' as const }),
    machineWatchNext: () => Promise.resolve({ ended: 'time' }),
    machineWatchClose: () => Promise.resolve({ ok: true as const }),
    machineWatcherForget: () => Promise.resolve({ ok: true as const }),
    machines: (context: string) => Promise.resolve({ context, items: [
      { id: 3, name: 'desk', os: 'windows', status: 'active' as const, online: true, holder: '', folder: 'C:\\Users\\u\\game', shares: ['screen' as const, 'skills' as const], skills: 2, skillsWaiting: 1, lastSeen: 1766300000, can: ['revoke' as const], blocked: false, live: ['screen' as const, 'mic' as const], asks: false, watchers: [] },
      { id: 7, name: 'build', os: 'linux', status: 'active' as const, online: false, holder: 'Roman (#5)', folder: '', shares: [], skills: 0, skillsWaiting: 0, lastSeen: 1766200000, can: ['revoke' as const], blocked: false, live: ['screen' as const, 'mic' as const], asks: false, watchers: [] },
    ] }),
    explorerSources: (context: string) => Promise.resolve([{ id: 'sandbox:' + context, kind: 'sandbox' as const, online: true }]),
    explorerList: (_source, paths) => Promise.resolve(paths.map(path => ({ path, state: 'ready' as const, repo: false, more: 0, items: (path === '' ? ['src/', 'docs/', 'README.md', 'logo.png', '.env'] : path === 'src' ? ['App/', 'index.php', 'main.ts'] : ['Kernel.php', 'notes.md'])
      .map(name => ({ name: name.replace('/', ''), kind: name.endsWith('/') ? 'folder' as const : 'file' as const, size: 1200, modified: 1766300000, repo: false, secret: name === '.env' })) }))),
    explorerRead: (_source, path, consent) => Promise.resolve({ path, size: 1200, modified: 1766300000, kind: path.endsWith('.png') ? 'binary' as const : 'text' as const, secret: path === '.env', consent: path === '.env' && consent !== true, url: path === '.env' && consent !== true ? null : '/story/' + path }),
    explorerFind: () => Promise.resolve({ items: [{ path: 'src/App/Kernel.php', kind: 'file' as const, secret: false }], more: true }),
    explorerWrite: () => Promise.resolve({ state: 'done' as const, sha256: 'b'.repeat(64) }),
    explorerMake: () => Promise.resolve({ state: 'done' as const, sha256: '' }),
    explorerMove: () => Promise.resolve({ state: 'done' as const, sha256: '' }),
    explorerDrop: () => Promise.resolve({ state: 'done' as const, sha256: '' }),
    explorerWatch: () => Promise.resolve(0),
    gitRepos: () => Promise.resolve({ items: [], off: false, make: false }),
    gitStatus: () => Promise.resolve({ error: '' }),
    gitDiff: () => Promise.resolve({ error: '' }),
    gitLog: () => Promise.resolve({ error: '' }),
    gitCommit: () => Promise.resolve({ error: '' }),
    gitBranches: () => Promise.resolve({ error: '' }),
    gitCompare: () => Promise.resolve({ error: '' }),
    gitBlame: () => Promise.resolve({ error: '' }),
    gitFile: () => Promise.resolve({ error: '' }),
    gitCreate: () => Promise.resolve({ error: '' }),
    gitDrop: () => Promise.resolve({ error: '' }),
    gitAct: () => Promise.resolve({ error: '' }),
    gitRemotes: () => Promise.resolve({ error: '' }),
    gitAccesses: () => Promise.resolve({ error: '' }),
    gitAccess: () => Promise.resolve({ error: '' }),
    gitAuthor: () => Promise.resolve({ error: '' }),
    subagentAct: () => Promise.resolve({ ok: true, text: 'The delegation stopped.' }),
    daemonLog: () => Promise.resolve('2026-12-21 16:20 replied to 2 vacancies\n2026-12-21 16:40 nothing new\n'),
    jobRuns: () => Promise.resolve([
      { number: 42, at: '2026-12-21T18:30:00+03:00', outcome: 'done', tokens: 182000, result: 'Sent 2 replies, a captcha stopped the third.', actions: 'http_request ×2' },
      { number: 41, at: '2026-12-21T18:00:00+03:00', outcome: 'skipped', tokens: 0, result: '', actions: '' },
    ]), modelCatalog: () => Promise.resolve([{ id: 'openrouter:google/gemini-flash', detail: '1000K · $0.1/$0.4' }]), settings: () => Promise.resolve(sampleSettings), machineCode: () => Promise.resolve({ error: 'stories' }),
    members: () => Promise.resolve([{ id: 1, name: 'Ann', creator: true }, { id: 2, name: 'Bob', creator: false }]),
    project: (id) => Promise.resolve({ id, name: 'Site', goal: 'Build and run the company site', status: 'active', access: 'own', owner: { id: 1, name: 'Ann' }, members: [{ id: 2, name: 'Bob', level: 'write' }, { id: 3, name: 'Eve', level: 'read' }] }),
    projectFiles: () => Promise.resolve({ path: '', items: [{ name: 'src', dir: true, size: 0, modified: null }, { name: 'README.md', dir: false, size: 4200, modified: null }] }),
    forgetInfo: () => undefined,
    chatSettings: () => Promise.resolve({}),
    suggest: () => Promise.resolve(null),
    chatInfo: () => Promise.resolve({ project: null, model: 'anthropic/claude-sonnet', effort: 'medium', usage: '$0.42', context: { used: 83000, limit: 100000 }, choice: { model: null, effort: null } }),
    runSteps: () => Promise.resolve(null), runStep: () => Promise.resolve(null),
    chatModels: () => Promise.resolve({ items: [{ model: 'anthropic/claude-sonnet', roles: ['main'] }, { model: 'anthropic/claude-opus', roles: ['strong'] }], choice: null, efforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], effort: null, categories: [{ category: 'speech', items: ['parakeet:unified-asr-0.6b', 'nemotron:asr-streaming-0.6b'], choice: null }, { category: 'image', items: ['openrouter:google/gemini-image'], choice: null }] }),
    setChatModel: () => Promise.resolve(true),
    setChatEffort: () => Promise.resolve(true),
    chatContexts: () => Promise.resolve({ items: [{ id: 'personal', kind: 'personal', project: null, title: 'personal context' }, { id: 'project:1', kind: 'project', project: 1, title: 'Site' }], current: 'personal' }),
    setChatContext: () => Promise.resolve(true),
    layout: () => Promise.resolve({ layout: {}, version: 0, dropped: [] }),
    putLayout: () => Promise.resolve(1),
    windows: () => Promise.resolve(null),
    putWindow: () => Promise.resolve(null),
    removeWindow: () => Promise.resolve(false),
    dictate: () => Promise.resolve('dictated words'),
    openSpeechStream: () => Promise.resolve(null),
    dictationModels: () => Promise.resolve(null),
    openConversation: () => Promise.resolve(null),
    speechVoices: () => Promise.resolve([{ id: 'openai:gpt-voice', title: 'gpt-voice (openai)' }]),
    conversationModel: () => Promise.resolve('parakeet:unified-asr-0.6b'),
    refreshFeatures: () => Promise.resolve(),
    sidebarNodes: () => Promise.resolve(null),
    putSidebarNodes: () => Promise.resolve(null),
    commands: () => Promise.resolve([{ name: '/new', args: '', about: 'Start a new conversation' }, { name: '/model', args: '[name]', about: 'The model of this chat' }]),
  };
}

/** The bytes behind the tickets of the stories: a text for a text, a small picture for the rest. */
export const storyBytes = (path: string, want?: 'media' | 'text'): Promise<Blob | null> => Promise.resolve(!path.startsWith('/story/') ? null
  : want === 'text' ? new Blob([path.endsWith('.md') ? '# Notes\n\n- one\n- two\n' : "<?php\n\nnamespace App;\n\nfinal class Kernel {\n    public function run(): int {\n        return 0; // " + path + "\n    }\n}\n"], { type: 'text/plain' })
    : new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], { type: 'image/png' }));
