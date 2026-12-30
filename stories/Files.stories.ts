import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';
import { computed } from 'vue';
import { createImages } from '../src/app/images.js';
import type { Session } from '../src/app/session.js';
import ContextMenu from '../src/components/ContextMenu.vue';
import ExplorerColumn from '../src/files/ExplorerColumn.vue';
import HistoryPanel from '../src/files/HistoryPanel.vue';
import type { GitItem, GitStatus } from '../src/protocol/index.js';
import CodeView from '../src/files/CodeView.vue';
import FileTree from '../src/files/FileTree.vue';
import type { Entry, Folder } from '../src/files/tree.js';
import source from '../src/files/FileTree.vue?raw';

// The file explorer without a server: the tree of files and the text of one.
// spec: brief/client-app.md#панель-файлов (main repository)
const meta: Meta = { title: 'Files/Explorer' };
export default meta;

const f = (...names: string[]): Entry[] => names.map(name => ({ name, kind: 'file' }));
const d = (...names: string[]): Entry[] => names.map(name => ({ name, kind: 'folder' }));
const ready = (entries: Entry[], more = 0): Folder => ({ state: 'ready', entries, more });
const sample = new Map<string, Folder>([
  ['', ready([...d('.git', '.github', '.idea', 'docs', 'node_modules', 'public', 'src', 'test', 'vendor', 'other'), ...f('.gitignore', 'composer.json', 'composer.lock', 'docker-compose.yml', 'Dockerfile', 'LICENSE', 'package.json', 'README.md', 'tsconfig.json', 'data.unknownext', 'photo\u202Egpj.exe'),
    { name: '.env', kind: 'file', secret: true, ignored: true }, { name: 'current', kind: 'link' }])],
  ['src', ready([...d('App'), ...f('index.php', 'main.go', 'main.ts', 'Panel.vue', 'style.css', 'page.html', 'run.sh', 'data.sql', 'app.py', 'lib.rs', 'pic.png', 'doc.pdf', 'a.zip', 'x.yaml', 'x.json')], 120)],
  ['docs', { state: 'reading', entries: [], more: 0 }],
  ['test', { state: 'failed', entries: [], more: 0 }],
  ['other', ready([])],
]);
const many = new Map<string, Folder>([['', ready(Array.from({ length: 50_000 }, (_, i) => ({ name: `file${i}.${['ts', 'php', 'md', 'go'][i % 4]}`, kind: 'file' as const })))]]);

const story = (folders: Map<string, Folder>, opened: string[]): StoryObj => ({
  render: () => ({
    components: { FileTree, CodeView },
    setup: () => {
      const open = ref(new Set(opened));
      const selected = ref<string | null>('src');
      return { open, selected, folders, source, toggle: (p: string, on: boolean) => {
        const next = new Set(open.value);
        if (on) { next.add(p); } else { next.delete(p); }
        open.value = next;
      } };
    },
    template: `<div class="flex h-screen">
      <div class="m-console w-72 shrink-0 border-e border-default" style="background: var(--c-bg)"><FileTree :folders="folders" :open="open" :selected="selected" label="Files" @toggle="toggle" @select="selected = $event" /></div>
      <div class="m-console min-w-0 flex-1"><CodeView :text="source" path="FileTree.vue" /></div>
      <div class="w-72 shrink-0 border-s border-default"><FileTree :folders="folders" :open="open" :selected="selected" label="Files" @toggle="toggle" @select="selected = $event" /></div>
    </div>`,
  }),
});
export const Sample: StoryObj = story(sample, ['src', 'docs', 'test', 'other']);
export const FiftyThousand: StoryObj = story(many, []);

// --- git: a source with a root repository, a submodule and a repository beside it
const NEW = source.replace('const INDENT = 14;', 'const INDENT = 16;\nconst STEP = 2;').replace('const OVERSCAN = 10;\n', '');
const at = (line: string): number => source.split('\n').indexOf(line);
const from = at('const INDENT = 14;');
const old = source.split('\n');
const PATCH = `@@ -${from - 2},7 +${from - 2},7 @@\n${old.slice(from - 3, from).map(l => ' ' + l).join('\n')}\n-const INDENT = 14;\n-const OVERSCAN = 10;\n+const INDENT = 16;\n+const STEP = 2;\n${old.slice(from + 2, from + 4).map(l => ' ' + l).join('\n')}\n`;
const item = (path: string, index: GitItem['index'], work: GitItem['work'] = null): GitItem => ({ path, index, work, from: null });
const clean: GitStatus = { branch: 'master', head: 'abcdef1234567890'.padEnd(40, '0'), upstream: 'origin/master', ahead: 2, behind: 1, items: [], ignored: [], snapshots: [], more: false, staged: '' };
const states: Record<string, GitStatus> = {
  '': { ...clean, items: [item('src/files/FileTree.vue', null, 'modified'), item('src/new.ts', null, 'untracked'), item('docs/a.md', 'added', 'modified'), item('old.txt', null, 'deleted'), item('conflict.php', 'conflict', 'conflict'), item('packages/editor', null, 'modified'), { path: 'README.md', index: 'renamed', work: null, from: 'READ.md' }],
    ignored: ['node_modules/'], snapshots: [{ id: 3, at: 1_798_000_000, reason: 'before a turn' }] },
  'packages/editor': { ...clean, items: [item('src/Editor.vue', 'modified')] },
  'site': { ...clean, branch: 'dev' },
};
const answers: Partial<Record<keyof Session, unknown>> = {
  agent: computed(() => ({ connection: 'online', panels: {}, member: { id: 1 }, features: ['explorer', 'explorer.git', 'explorer.history'] })), has: () => true,
  explorerSources: () => Promise.resolve([{ id: 'sandbox:project:3', kind: 'sandbox', online: true }, { id: 'machine:7:project:3', kind: 'machine', online: true, name: 'workstation' }, { id: 'machine:8:project:3', kind: 'machine', online: false, name: 'laptop', why: 'offline' }]),
  explorerList: (_s: string, paths: string[]) => Promise.resolve(paths.map(path => ({ path, state: 'ready', repo: false, more: 0, items: ({
    '': [['src', 'folder'], ['docs', 'folder'], ['node_modules', 'folder'], ['packages', 'folder'], ['site', 'folder'], ['README.md', 'file'], ['conflict.php', 'file'], ['LICENSE', 'file']],
    'src': [['files', 'folder'], ['new.ts', 'file'], ['main.ts', 'file']], 'src/files': [['FileTree.vue', 'file'], ['tree.ts', 'file']], 'docs': [['a.md', 'file']], 'packages': [['editor', 'folder']], 'packages/editor': [['package.json', 'file']],
  } as Record<string, [string, string][]>)[path]?.map(([name, kind]) => ({ name, kind, size: 100, modified: 1, repo: false, secret: false })) ?? [] }))),
  explorerRead: (_s: string, path: string) => Promise.resolve(path === 'old.txt' ? { error: 'gone' } : { path, size: 100, modified: 1, kind: 'text', secret: false, consent: false, url: '/x' }),
  gitRepos: () => Promise.resolve({ items: [{ path: '', kind: 'created', branch: 'master', head: 'abc' }, { path: 'packages/editor', kind: 'submodule', branch: 'master', head: 'abc' }, { path: 'site', kind: 'repository', branch: 'dev', head: 'abc' }], off: false, make: true, branches: true, act: true }),
  gitAct: () => new Promise(r => setTimeout(() => r({ state: 'done', text: '', skipped: [] }), 400)), gitAuthor: (set?: unknown) => Promise.resolve(set ?? { name: 'Ann Lee', mail: 'ann@example.org' }), gitAccess: () => Promise.resolve({ state: 'done', text: '', skipped: [] }),
  gitAccesses: () => Promise.resolve({ secrets: ['github', 'gitlab'], keys: ['deploy'] }),
  gitRemotes: () => Promise.resolve({ own: false, items: [{ name: 'origin', url: 'https://example.org/team/site.git', usable: true, access: { kind: 'secret', name: 'github', user: '' } }, { name: 'backup', url: 'ssh://git@example.org/site.git', usable: true, access: null }, { name: 'old', url: 'git://example.org/site.git', usable: false, access: null }] }),
  gitStatus: (_s: string, repo: string) => Promise.resolve(states[repo]),
  gitDiff: (_s: string, _r: string, path: string) => Promise.resolve({ consent: false, binary: false, cut: false, ...(path === 'old.txt' ? { state: 'deleted', patch: '@@ -1,2 +0,0 @@\n-first line\n-second line\n' } : { state: 'modified', patch: PATCH }) }),
};
const hashOf = (n: number): string => n.toString(16).padStart(40, 'abcdef1234567890');
const SUBJECTS = ['feat(files): show git in the explorer of the client app and tell of every state a file may have', 'fix(tree): keep the row in sight', 'docs: describe <b>the history</b>', 'chore(deps): pin the editor'];
const commits = Array.from({ length: 60 }, (_, i) => ({
  hash: i === 0 ? clean.head : hashOf(i), parents: i % 9 === 2 ? [hashOf(i + 1), hashOf(i + 4)] : [hashOf(i + (i % 9 === 5 ? 3 : 1))], author: ['Ann Lee', 'Boris'][i % 2]!, mail: 'ann@example.org', at: 1_798_000_000 - i * 40_000, subject: SUBJECTS[i % 4]!, path: i > 2 ? 'src/files/Tree.vue' : 'src/files/FileTree.vue',
  refs: i === 0 ? [{ kind: 'head', name: 'master' }, { kind: 'tag', name: 'v0.20.23' }] : i === 2 ? [{ kind: 'remote', name: 'origin/master' }] : [],
}));
Object.assign(answers, {
  gitLog: (_s: string, _r: string, o: { skip: number; query: string }) => Promise.resolve({ from: clean.head, more: o.skip === 0, late: false, items: commits.slice(o.skip, o.skip + 40).filter(c => c.subject.includes(o.query)) }),
  gitCommit: (_s: string, _r: string, hash: string) => Promise.resolve({ ...commits.find(c => c.hash === hash)!, message: 'feat(files): show git in the explorer\n\n- the letters of the states, the changed files alone\n- the changes of a file over its text', cut: false, more: false, files: [
    { path: 'src/files/FileTree.vue', state: 'modified', from: null, added: 2, removed: 2 }, { path: 'src/new.ts', state: 'added', from: null, added: 20, removed: 0 }, { path: 'old.txt', state: 'deleted', from: null, added: 0, removed: 2 },
    { path: 'docs/b.md', state: 'renamed', from: 'docs/a.md', added: 1, removed: 1 }, { path: 'logo.png', state: 'modified', from: null, added: null, removed: null }] }),
  gitFile: () => Promise.resolve({ consent: false, size: NEW.length, text: NEW }),
  gitBranches: () => Promise.resolve({ more: false, items: [
    { kind: 'branch', name: 'master', hash: hashOf(0), at: 1, subject: '', head: true }, { kind: 'branch', name: 'feature/explorer', hash: hashOf(1), at: 1, subject: '', head: false },
    { kind: 'remote', name: 'origin/master', hash: hashOf(2), at: 1, subject: '', head: false }, { kind: 'tag', name: 'v0.20.23', hash: hashOf(0), at: 1, subject: '', head: false }] }),
  gitCompare: () => Promise.resolve({ base: hashOf(2), ahead: 2, behind: 1, more: false, files: [{ path: 'src/files/FileTree.vue', state: 'modified', from: null, added: 2, removed: 2 }, { path: 'src/new.ts', state: 'added', from: null, added: 20, removed: 0 }] }),
  gitBlame: () => Promise.resolve({ consent: false, late: false, commits: commits.slice(0, 3).map(({ hash, author, mail, at, subject }) => ({ hash, author, mail, at, subject })), lines: [[1, 2, 0], [3, 1, 1], [4, 3, 2], [7, 1, -1], [8, 100, 0]] }),
});
export const History: StoryObj = {
  render: () => ({
    components: { ExplorerColumn, HistoryPanel },
    setup: () => ({
      session: answers as unknown as Session, images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(new Blob([NEW], { type: 'text/plain' }))),
      wanted: { pane: `file:commit.${hashOf(1)}:sandbox:project:3:/`, stay: true },
    }),
    template: `<div class="m-console flex h-screen"><ExplorerColumn class="min-w-0 flex-1" :session="session" context="project:3" :images="images" :wanted="wanted" />
      <HistoryPanel class="w-80 shrink-0 border-s border-default" :session="session" context="project:3" :file="{ source: 'sandbox:project:3', path: 'src/files/FileTree.vue' }" :current="wanted.pane" /></div>`,
  }),
};
export const Git: StoryObj = {
  render: () => ({
    components: { ExplorerColumn },
    setup: () => ({
      session: answers as unknown as Session, images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(new Blob([NEW], { type: 'text/plain' }))),
      wanted: { pane: 'file:text:sandbox:project:3:/src/files/FileTree.vue', stay: true },
    }),
    template: '<div class="m-console h-screen"><ExplorerColumn :session="session" context="project:3" :images="images" :wanted="wanted" /></div>',
  }),
};
/** the same source, where the member may change files; the first saving finds another text there */
let written = 0;
export const Editing: StoryObj = {
  render: () => ({
    components: { ExplorerColumn, ContextMenu },
    setup: () => ({
      session: {
        ...answers,
        explorerSources: () => Promise.resolve([{ id: 'sandbox:project:3', kind: 'sandbox', online: true, edit: true }]),
        explorerWrite: () => Promise.resolve({ state: written++ === 0 ? 'changed' : 'done', sha256: 'b'.repeat(64) }),
        explorerDrop: (_s: string, _p: string, forever = false) => Promise.resolve({ state: forever ? 'done' : 'unkept', sha256: '' }),
      } as unknown as Session,
      images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(new Blob([NEW], { type: 'text/plain' }))),
      wanted: { pane: 'file:text:sandbox:project:3:/src/files/FileTree.vue', stay: true },
    }),
    template: '<div class="m-console h-screen"><ExplorerColumn :session="session" context="project:3" :images="images" :wanted="wanted" /><ContextMenu /></div>',
  }),
};
