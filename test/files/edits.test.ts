import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, watch } from 'vue';
import { menuFor } from '../../src/app/context-menu.js';
import { hasUnsaved } from '../../src/app/guards.js';
import { createImages } from '../../src/app/images.js';
import { carriedColours, carriedLine } from '../../src/files/carried.js';
import CodeView from '../../src/files/CodeView.vue';
import { beganOf, editsOf } from '../../src/files/edits.js';
import ExplorerColumn from '../../src/files/ExplorerColumn.vue';
import FilesPanel from '../../src/files/FilesPanel.vue';
import FileView from '../../src/files/FileView.vue';
import { useLang } from '../../src/i18n.js';
import { decodeEdited, decodeSources } from '../../src/protocol/index.js';
import { fakeSession, type Fake } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const SOURCE = 'sandbox:project:3';
const PATH = 'a.md';
const PANE = `file:text:${SOURCE}:/${PATH}`;
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
// the sum of a text is counted off the thread: how long that takes is not a number of steps
const sums = new Set<Promise<unknown>>();
const digest = crypto.subtle.digest.bind(crypto.subtle);
vi.spyOn(crypto.subtle, 'digest').mockImplementation((...of) => {
  const sum = digest(...of);
  sums.add(sum);
  void sum.finally(() => sums.delete(sum));
  return sum;
});
const settle = async (): Promise<void> => {
  do {
    await Promise.all(sums);
    for (let i = 0; i < 12; i++) {
      await flushPromises();
    }
  } while (sums.size > 0);
};

let disk = 'one\r\ntwo\r\n';
const imagesOf = () => createImages(() => Promise.resolve('/x'), vi.fn(() => Promise.resolve<Blob | null>(new Blob([bytes(disk) as Uint8Array<ArrayBuffer>], { type: 'text/plain' }))));

function session(id = SOURCE): Fake {
  const s = fakeSession({});
  s.set(st => ({ ...st, agents: Object.fromEntries(Object.entries(st.agents).map(([k, a]) => [k, { ...a, features: [...a.features, 'explorer', 'explorer.edit'] }])) }));
  s.calls.explorerSources.mockImplementation(() => Promise.resolve([{ id, kind: id.startsWith('machine') ? 'machine' : 'sandbox', online: true, edit: true }]));
  s.calls.explorerRead.mockImplementation((_s, path) => Promise.resolve({ path, size: disk.length, modified: 1, kind: 'text', secret: false, consent: false, url: '/api/app/files/' + 'x'.repeat(32) }));
  return s;
}
async function view(s: Fake) {
  const v = mount(FileView, { props: { session: s, file: { view: 'text', source: SOURCE, path: PATH }, images: imagesOf() }, global, attachTo: document.body });
  await settle();
  return v;
}
const type = async (v: Awaited<ReturnType<typeof view>>, lines: string[]): Promise<void> => {
  v.findComponent(CodeView).vm.$emit('change', lines);
  await settle();
};

beforeEach(() => {
  disk = 'one\r\ntwo\r\n';
  localStorage.clear();
});
afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

describe('rows of the tree dragged', () => {
  const drag = (v: { element: Element }, type: string, data = new DataTransfer()): DragEvent => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
    Object.defineProperty(e, 'dataTransfer', { value: data });
    v.element.dispatchEvent(e);
    return e;
  };
  async function tree(s = session()) {
    s.calls.explorerMove.mockResolvedValue({ state: 'done', sha256: '' });
    const v = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    const row = (path: string) => v.get(`[data-tree-row="${path}"]`);
    return { s, v, row };
  }

  it('go into a folder, and can be taken back', async () => {
    const { s, v, row } = await tree();
    expect(row('a.md').attributes('draggable')).toBe('true');
    drag(row('a.md'), 'dragstart');
    expect(v.emitted('drag')?.[0]?.[0], 'a pane may take the file as well').toBe(PANE);
    expect(drag(row('.env'), 'dragover').defaultPrevented, 'it lies there already').toBe(false);
    expect(drag(row('src'), 'dragover').defaultPrevented).toBe(true);
    await nextTick();
    expect(row('src').classes()).toContain('m-tree-into');
    drag(row('src'), 'drop');
    window.dispatchEvent(new Event('dragend'));
    await settle();
    expect(s.calls.explorerMove).toHaveBeenLastCalledWith(SOURCE, 'a.md', 'src/a.md', false);
    await v.get('[data-files-back]').trigger('click');
    await settle();
    expect(s.calls.explorerMove).toHaveBeenLastCalledWith(SOURCE, 'src/a.md', 'a.md', false);
    expect(v.find('[data-files-back]').exists()).toBe(false);
    v.unmount();
  });

  it('do not go into themselves, from another tree or without the right', async () => {
    const { s, v, row } = await tree();
    await row('src').trigger('click');
    await settle();
    drag(row('src'), 'dragstart');
    expect(v.emitted('drag'), 'a folder is no pane').toBeUndefined();
    expect(drag(row('src'), 'dragover').defaultPrevented).toBe(false);
    expect(drag(row('src/App.php'), 'dragover').defaultPrevented).toBe(false);
    window.dispatchEvent(new Event('dragend'));
    expect(drag(row('src'), 'dragover').defaultPrevented, 'something from elsewhere').toBe(false);
    drag(row('src/App.php'), 'dragstart');
    expect(drag(v.get('[data-file-tree]'), 'dragover').defaultPrevented, 'the empty place is the root').toBe(true);
    drag(v.get('[data-file-tree]'), 'drop');
    window.dispatchEvent(new Event('dragend'));
    await settle();
    expect(s.calls.explorerMove).toHaveBeenLastCalledWith(SOURCE, 'src/App.php', 'App.php', false);
    v.unmount();
    const other = session();
    other.calls.explorerSources.mockResolvedValue([{ id: SOURCE, kind: 'sandbox', online: true }]);
    const plain = await tree(other);
    expect([plain.row('src').attributes('draggable'), plain.row('a.md').attributes('draggable')]).toEqual(['false', 'true']);
    drag(plain.row('a.md'), 'dragstart');
    expect(drag(plain.row('src'), 'dragover').defaultPrevented).toBe(false);
    window.dispatchEvent(new Event('dragend'));
    plain.v.unmount();
  });

  it('tell in the window of the move why it did not work out', async () => {
    const { s, v, row } = await tree();
    s.calls.explorerMove.mockResolvedValueOnce({ state: 'exists', sha256: '' });
    drag(row('a.md'), 'dragstart');
    drag(row('src'), 'dragover');
    drag(row('src'), 'drop');
    window.dispatchEvent(new Event('dragend'));
    await settle();
    expect(document.querySelector('[data-file-name-error]')?.textContent).toContain('already');
    expect(document.querySelector<HTMLInputElement>('[data-file-name] input, input[data-file-name]')?.value).toBe('src/a.md');
    v.unmount();
  });
});

describe('what is saved over', () => {
  it('keeps the line breaks and the byte order mark, and refuses a text it cannot put together again', async () => {
    const got = await beganOf(bytes('\ufeffa\r\nb'), false);
    expect(got).toEqual({ lines: ['a', 'b'], format: { eol: '\r\n', bom: true }, sum: sha('\ufeffa\r\nb'), consent: false });
    expect(await beganOf(bytes('a\r\nb\nc'), false)).toBeNull();
    expect(await beganOf(new Uint8Array([97, 0xff, 98]), false)).toBeNull();
  });
  it('reads the answers of the server by their shape', () => {
    expect(decodeEdited({ state: 'done', sha256: 'a'.repeat(64) })).toEqual({ state: 'done', sha256: 'a'.repeat(64) });
    expect(decodeEdited({ state: 'odd', sha256: 5 })).toEqual({ state: 'failed', sha256: '' });
    expect(decodeSources({ items: [{ id: SOURCE, kind: 'sandbox', online: true, edit: 'yes' }] })![0]).not.toHaveProperty('edit');
  });
});

describe('a file being edited', () => {
  it('saves with the sum it began with and in the breaks it had', async () => {
    const s = session();
    const v = await view(s);
    await v.get('[data-file-edit]').trigger('click');
    await settle();
    expect(v.emitted('open')).toEqual([[PANE, 'stay']]);
    expect(v.findComponent(CodeView).props('editable')).toBe(true);
    expect(v.find('[data-file-save]').exists()).toBe(false);
    await type(v, ['one', 'two!', '']);
    expect(hasUnsaved.value).toBe(true);
    s.calls.explorerWrite.mockImplementationOnce((_s, _p, text) => {
      disk = text;
      return Promise.resolve({ state: 'done', sha256: sha(text) });
    });
    // the old text is not there even for a moment: the caret would be cut to it
    const seen: (readonly string[])[] = [];
    watch(() => v.findComponent(CodeView).props('lines'), (lines) => {
      seen.push(lines as readonly string[]);
    }, { flush: 'sync' });
    await v.get('[data-file-view]').trigger('keydown', { code: 'KeyS', key: 'ы', ctrlKey: true });
    await settle();
    expect(s.calls.explorerWrite).toHaveBeenCalledWith(SOURCE, PATH, 'one\r\ntwo!\r\n', sha('one\r\ntwo\r\n'), false);
    expect(v.find('[data-file-unsaved]').exists()).toBe(false);
    expect(hasUnsaved.value).toBe(false);
    expect(v.findComponent(CodeView).props('lines')).toEqual(['one', 'two!', '']);
    expect(seen.filter(l => JSON.stringify(l) !== JSON.stringify(['one', 'two!', '']))).toEqual([]);
    v.unmount();
  });

  it('says to paste with the keys when the browser keeps the clipboard to itself', async () => {
    const v = await view(session());
    v.findComponent(CodeView).vm.$emit('refused');
    await nextTick();
    expect(v.get('[data-file-refused]').text()).toContain('Ctrl+V');
    v.unmount();
  });

  it('begins with the typing itself, in the text that is looked at: no button is pressed and the caret stays', async () => {
    const s = session();
    const v = await view(s);
    const looked = v.findComponent(CodeView);
    const element = looked.element as Element;
    // the sum of the text is counted meanwhile, off the thread
    await vi.waitFor(() => expect(looked.props('editable')).toBe(true));
    expect(v.get('[data-file-edit]').attributes('aria-pressed')).toBe('false');
    looked.vm.$emit('change', ['one', 'two!', '']);
    await settle();
    expect(v.find('[data-file-unsaved]').exists()).toBe(true);
    expect(v.emitted('open')).toHaveLength(1);
    expect(v.findComponent(CodeView).element, 'the same editor goes on').toBe(element);
    v.unmount();
  });

  it('drops the mark when the text is again as it was', async () => {
    const s = session();
    const v = await view(s);
    await v.get('[data-file-edit]').trigger('click');
    await settle();
    await type(v, ['x', 'two', '']);
    expect(v.find('[data-file-unsaved]').exists()).toBe(true);
    await type(v, ['one', 'two', '']);
    expect(v.find('[data-file-unsaved]').exists()).toBe(false);
    v.unmount();
  });

  it('asks which text stays when another one was written meanwhile', async () => {
    const s = session();
    const v = await view(s);
    await v.get('[data-file-edit]').trigger('click');
    await settle();
    await type(v, ['mine', '']);
    disk = 'theirs\n';
    s.calls.explorerWrite.mockResolvedValueOnce({ state: 'changed', sha256: '' });
    await v.get('[data-file-save]').trigger('click');
    await settle();
    expect(v.find('[data-file-clash]').exists()).toBe(true);
    expect(v.findComponent(CodeView).props('lines')).toEqual(['mine', '']);
    await v.get('[data-file-over]').trigger('click');
    await settle();
    expect(s.calls.explorerWrite).toHaveBeenLastCalledWith(SOURCE, PATH, 'mine\r\n', sha('theirs\n'), false);
    v.unmount();
  });

  it('keeps the text when the tab is away and says when the file is gone', async () => {
    const s = session();
    let v = await view(s);
    await v.get('[data-file-edit]').trigger('click');
    await settle();
    await type(v, ['mine', '']);
    v.unmount();
    s.calls.explorerRead.mockResolvedValue({ error: 'There is no such file' });
    v = await view(s);
    expect(v.findComponent(CodeView).props('lines')).toEqual(['mine', '']);
    expect(v.find('[data-file-clash]').text()).toContain('no more');
    await v.get('[data-file-over]').trigger('click');
    await settle();
    expect(s.calls.explorerWrite).toHaveBeenLastCalledWith(SOURCE, PATH, 'mine\r\n', '', false);
    v.unmount();
  });

  it('does not show an unsaved text of a place of secrets before the question', async () => {
    const s = session();
    editsOf(s).change(SOURCE, PATH, ['TOKEN=1'], { lines: [''], format: { eol: '\n', bom: false }, sum: sha(''), consent: true });
    s.calls.explorerRead.mockResolvedValue({ path: PATH, size: 1, modified: 1, kind: 'unknown', secret: true, consent: true, url: null });
    const v = await view(s);
    expect(v.find('[data-file-agree]').exists()).toBe(true);
    expect(v.findComponent(CodeView).exists()).toBe(false);
    v.unmount();
  });

  it('offers no editing where the server gives no right', async () => {
    const s = session();
    s.calls.explorerSources.mockResolvedValue([{ id: SOURCE, kind: 'sandbox', online: true }]);
    const v = await view(s);
    expect(v.find('[data-file-edit]').exists()).toBe(false);
    v.unmount();
  });

  it('keeps what was typed while the text was being written', async () => {
    const s = session();
    const edits = editsOf(s);
    const began = (await beganOf(bytes('a'), false))!;
    edits.change(SOURCE, PATH, ['ab'], began);
    let done: (v: { state: 'done'; sha256: string }) => void = () => undefined;
    s.calls.explorerWrite.mockReturnValueOnce(new Promise((r) => {
      done = r;
    }));
    const saving = edits.save(SOURCE, PATH);
    edits.change(SOURCE, PATH, ['abc'], began);
    done({ state: 'done', sha256: sha('ab') });
    await saving;
    expect(edits.of(SOURCE, PATH)).toMatchObject({ lines: ['ab'], now: ['abc'], sum: sha('ab'), saving: false });
    edits.moved(SOURCE, PATH, 'docs/b.md');
    expect(edits.of(SOURCE, 'docs/b.md')?.now).toEqual(['abc']);
    expect(edits.of(SOURCE, PATH)).toBeUndefined();
  });
});

describe('a tab with an unsaved text', () => {
  it('stays with its file when the file or its folder gets another name', async () => {
    const s = session();
    const [text, history, other] = [`file:text:${SOURCE}:/docs/a.md`, `file:history:${SOURCE}:/docs/a.md`, `file:text:${SOURCE}:/docs2/a.md`];
    const col = mount(ExplorerColumn, { props: { session: s, context: 'project:3', images: imagesOf(), wanted: { pane: text, stay: true } }, global, attachTo: document.body });
    for (const pane of [history, other, text]) {
      await col.setProps({ wanted: { pane, stay: true } });
    }
    await settle();
    editsOf(s).change(SOURCE, 'docs/a.md', ['x'], (await beganOf(bytes(disk), false))!);
    editsOf(s).moved(SOURCE, 'docs', 'notes');
    await settle();
    expect(col.findAll('[data-explorer-tab]').map(e => e.attributes('data-explorer-tab'))).toEqual([text.replace('docs', 'notes'), history.replace('docs', 'notes'), other]);
    expect(col.get('[data-file-view]').attributes('data-file-view')).toBe('notes/a.md');
    expect(col.find('[data-tab-unsaved]').exists()).toBe(true);
    editsOf(s).drop(SOURCE, 'notes/a.md');
    col.unmount();
  });

  it('asks before it closes: stay, drop or save', async () => {
    const s = session();
    const col = mount(ExplorerColumn, { props: { session: s, context: 'project:3', images: imagesOf(), wanted: { pane: PANE, stay: true } }, global, attachTo: document.body });
    await settle();
    const began = (await beganOf(bytes(disk), false))!;
    const dirty = (): void => editsOf(s).change(SOURCE, PATH, ['x'], began);
    dirty();
    await nextTick();
    expect(col.find('[data-tab-unsaved]').exists()).toBe(true);
    const press = async (what: string): Promise<void> => {
      document.querySelector<HTMLElement>(what)!.click();
      await settle();
    };
    await col.get('[data-explorer-close]').trigger('click');
    await settle();
    await press('[data-close-stay]');
    expect(col.findAll('[data-explorer-tab]')).toHaveLength(1);
    await col.get('[data-explorer-close]').trigger('click');
    await settle();
    await press('[data-close-save]');
    expect(s.calls.explorerWrite).toHaveBeenCalledTimes(1);
    expect(col.findAll('[data-explorer-tab]')).toHaveLength(0);
    col.unmount();
  });
});

describe('files and folders from the tree', () => {
  const menu = (v: ReturnType<typeof mount>, path: string) => menuFor(v.get(`[data-tree-row="${path}"]`).element, null, { edit: null, openLink: null, copyText: () => undefined }).flat();
  async function panel(s: Fake) {
    const v = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await settle();
    return v;
  }
  const setName = async (text: string): Promise<void> => {
    const el = document.querySelector<HTMLInputElement>('[data-file-name] input, input[data-file-name]')!;
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const press = async (what: string): Promise<void> => {
    document.querySelector<HTMLElement>(what)!.click();
    await settle();
  };

  it('makes a file in the folder of the row and opens it', async () => {
    const s = session();
    const v = await panel(s);
    menu(v, 'src').find(i => i.label === 'New file')!.run();
    await settle();
    await setName('a/b');
    expect(document.querySelector<HTMLButtonElement>('[data-file-name-ok]')!.disabled).toBe(true);
    expect(document.querySelector('[data-file-name-error]')?.textContent, 'and it says why').toContain('cannot be a name');
    await setName('new.ts');
    expect(document.querySelector('[data-file-name-error]')).toBeNull();
    await press('[data-file-name-ok]');
    expect(s.calls.explorerMake).toHaveBeenCalledWith(SOURCE, 'src/new.ts', 'file', false);
    expect(v.emitted('open')!.at(-1)).toEqual([`file:text:${SOURCE}:/src/new.ts`, 'stay']);
    v.unmount();
  });

  it('asks once more for a name where secrets are kept', async () => {
    const s = session();
    s.calls.explorerMove.mockResolvedValueOnce({ state: 'asks', sha256: '' });
    const v = await panel(s);
    await v.get('[data-tree-row="a.md"]').trigger('click');
    await v.get('[data-file-tree]').trigger('keydown', { key: 'F2' });
    await settle();
    await setName('.env');
    await press('[data-file-name-ok]');
    expect(document.querySelector('[data-file-name-error]')!.textContent).toContain('Secrets');
    await press('[data-file-name-ok]');
    expect(s.calls.explorerMove.mock.calls).toEqual([[SOURCE, 'a.md', '.env', false], [SOURCE, 'a.md', '.env', true]]);
    v.unmount();
  });

  it('deletes after a question, and for good only after a second one', async () => {
    const s = session();
    s.calls.explorerDrop.mockResolvedValueOnce({ state: 'unkept', sha256: '' });
    const v = await panel(s);
    await v.get('[data-tree-row="a.md"]').trigger('click');
    await v.get('[data-file-tree]').trigger('keydown', { key: 'Delete' });
    await settle();
    expect(s.calls.explorerDrop).not.toHaveBeenCalled();
    await press('[data-confirm-ok]');
    expect(document.querySelector('[data-confirm-ok]')!.textContent).toContain('for good');
    await press('[data-confirm-ok]');
    expect(s.calls.explorerDrop.mock.calls).toEqual([[SOURCE, 'a.md', false], [SOURCE, 'a.md', true]]);
    expect(document.querySelector('[data-confirm-ok]')).toBeNull();
    v.unmount();
  });

  it('offers nothing to change without the right', async () => {
    const s = session();
    s.calls.explorerSources.mockResolvedValue([{ id: SOURCE, kind: 'sandbox', online: true }]);
    const v = await panel(s);
    expect(menu(v, 'a.md').some(i => i.label === 'Rename' || i.label === 'New file')).toBe(false);
    v.unmount();
  });

  it('asks a machine to tell of the folders on the screen, and to stop when they are gone', async () => {
    vi.useFakeTimers();
    try {
      const s = session('machine:4:project:3');
      const v = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
      await vi.advanceTimersByTimeAsync(600);
      expect(s.calls.explorerWatch).toHaveBeenLastCalledWith('machine:4:project:3', ['']);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(s.calls.explorerWatch).toHaveBeenCalledTimes(2);
      v.unmount();
      await vi.advanceTimersByTimeAsync(600);
      expect(s.calls.explorerWatch).toHaveBeenLastCalledWith('machine:4:project:3', []);
      await vi.advanceTimersByTimeAsync(200_000);
      expect(s.calls.explorerWatch).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the colours of a text just changed', () => {
  const word = (text: string) => [{ text, role: 'keyword' as const }];
  it('stay on the lines that stayed, and the changed line keeps its ends', () => {
    expect(carriedLine('constX a', [...word('const'), { text: ' a' }])).toEqual([...word('const'), ...word('X'), { text: ' a' }]);
    const got = carriedColours(['a', 'b', 'c'], ['a', 'n', 'b', 'c'], [word('a'), word('b'), word('c')]);
    expect(got.map(l => l.map(p => p.text).join(''))).toEqual(['a', 'n', 'b', 'c']);
    expect(carriedColours(['a', 'b', 'c'], ['a', 'c'], [word('a')])).toEqual([word('a')]);
  });
});
