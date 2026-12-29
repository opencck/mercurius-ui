import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';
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
