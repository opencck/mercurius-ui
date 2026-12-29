import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { menuFor } from '../../src/app/context-menu.js';
import { clearDrafts } from '../../src/app/drafts.js';
import { createImages } from '../../src/app/images.js';
import { activateInput } from '../../src/app/type-focus.js';
import ExplorerColumn from '../../src/files/ExplorerColumn.vue';
import { FILES_KEY } from '../../src/files/explorer.js';
import FilesPanel from '../../src/files/FilesPanel.vue';
import FileView from '../../src/files/FileView.vue';
import { createFileTabs } from '../../src/files/tabs.js';
import { useLang } from '../../src/i18n.js';
import { memoryStorage } from '../../src/settings/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const CONTEXT = 'project:3';
const SOURCE = 'sandbox:project:3';
const pane = (path: string): string => `file:text:${SOURCE}:/${path}`;
const reader = (type = 'text/plain', body = 'hello') => vi.fn((_path: string, _want?: 'media' | 'text') => Promise.resolve<Blob | null>(new Blob([body], { type })));
const imagesOf = (read = reader()) => createImages(() => Promise.resolve('/x'), read);

const revoke = vi.fn();

beforeEach(() => {
  revoke.mockClear();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:one');
  URL.revokeObjectURL = revoke;
});
afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

describe('the panel of files', () => {
  it('opens a folder in place and asks for a file by a click and by Enter', async () => {
    const session = fakeSession({});
    const view = mount(FilesPanel, { props: { session, context: CONTEXT }, global, attachTo: document.body });
    await flushPromises();
    await view.get('[data-tree-row="src"]').trigger('click');
    await flushPromises();
    await view.get('[data-tree-row="src/App.php"]').trigger('click');
    await view.get('[data-file-tree]').trigger('keydown', { key: 'Enter' });
    expect(view.emitted('open')).toEqual([[pane('src/App.php'), 'preview'], [pane('src/App.php'), 'stay']]);
  });

  it('offers a menu on a file; a place of secrets is not saved from it', async () => {
    const session = fakeSession({});
    const download = vi.fn();
    const insert = vi.fn();
    const stop = activateInput({ insert, focus: () => undefined });
    const view = mount(FilesPanel, { props: { session, context: CONTEXT, download, beside: true }, global, attachTo: document.body });
    await flushPromises();
    const menu = (path: string) => menuFor(view.get(`[data-tree-row="${path}"]`).element, null, { edit: null, openLink: null, copyText: () => undefined }).flat();
    expect(menu('a.md').map(i => i.label)).toEqual(['Open', 'Open beside', 'Download', 'Copy the path', 'Copy the name', 'Put the path into the input', 'Read again']);
    menu('a.md').find(i => i.label === 'Download')!.run();
    expect(download).toHaveBeenCalledWith('source:' + SOURCE, expect.objectContaining({ file: 'a.md', name: 'a.md' }));
    menu('a.md').find(i => i.label.startsWith('Put'))!.run();
    expect(insert).toHaveBeenCalledWith('a.md ');
    expect(menu('.env').map(i => i.label)).not.toContain('Download');
    expect(menu('src').map(i => i.label)).not.toContain('Open');
    stop();
  });

  it('finds by name', async () => {
    vi.useFakeTimers();
    const session = fakeSession({});
    const view = mount(FilesPanel, { props: { session, context: CONTEXT }, global, attachTo: document.body });
    await flushPromises();
    await view.get('input').setValue('app');
    await vi.advanceTimersByTimeAsync(300);
    await view.get('[data-found="src/App.php"]').trigger('click');
    vi.useRealTimers();
    expect(session.calls.explorerFind).toHaveBeenCalledWith(SOURCE, 'app');
    expect(view.emitted('open')).toEqual([[pane('src/App.php'), 'preview']]);
  });

  it('forgets what was open when the person signs out', () => {
    const storage = memoryStorage({ [FILES_KEY]: JSON.stringify({ [SOURCE]: ['src'] }) });
    clearDrafts(storage);
    expect(storage.get(FILES_KEY)).toBe('{}');
  });
});

describe('the tab of a file', () => {
  const file = (path: string) => ({ view: 'text' as const, source: SOURCE, path });

  it('shows a text and offers to save it', async () => {
    const download = vi.fn();
    const view = mount(FileView, { props: { session: fakeSession({}), file: file('a.md'), images: imagesOf(), download }, global, attachTo: document.body });
    await flushPromises();
    expect(view.attributes('data-file-shown')).toBe('text');
    await view.get('[data-file-download]').trigger('click');
    expect(download).toHaveBeenCalledWith('source:' + SOURCE, expect.objectContaining({ file: 'a.md' }));
  });

  it('asks before a place of secrets, and asks again when it is shown again', async () => {
    const read = reader();
    const session = fakeSession({});
    const view = mount(FileView, { props: { session, file: file('.env'), images: imagesOf(read), download: vi.fn() }, global, attachTo: document.body });
    await flushPromises();
    expect(view.attributes('data-file-shown')).toBe('ask');
    expect(read).not.toHaveBeenCalled();
    expect(view.find('[data-file-download]').exists()).toBe(false);
    await view.get('[data-file-agree]').trigger('click');
    await flushPromises();
    expect(view.attributes('data-file-shown')).toBe('text');
    expect(session.calls.explorerRead).toHaveBeenLastCalledWith(SOURCE, '.env', true);
    await view.setProps({ file: file('a.md') });
    await flushPromises();
    await view.setProps({ file: file('.env') });
    await flushPromises();
    expect(view.attributes('data-file-shown')).toBe('ask');
  });

  it('reads a changing file again at most once in a while, and keeps the text when that fails', async () => {
    vi.useFakeTimers();
    const session = fakeSession({});
    const view = mount(FileView, { props: { session, file: file('a.md'), images: imagesOf() }, global, attachTo: document.body });
    await vi.advanceTimersByTimeAsync(10);
    session.calls.explorerRead.mockImplementation(() => Promise.resolve({ error: 'too often' }));
    for (let i = 1; i <= 5; i++) {
      const main = session.state.value.agents.main!;
      session.state.value = { ...session.state.value, agents: { ...session.state.value.agents, main: { ...main, panels: { ...main.panels, ['files:' + CONTEXT]: i } } } };
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect(session.calls.explorerRead).toHaveBeenCalledTimes(2);
    expect(view.attributes('data-file-shown')).toBe('text');
    expect(view.get('[role="alert"]').text()).toBe('too often');
  });

  it('draws only what the bytes are: a page under the name of a picture is a card', async () => {
    const session = fakeSession({});
    session.calls.explorerRead.mockImplementation((_s: string, path: string) => Promise.resolve({ path, size: 5, modified: 1, kind: 'binary' as const, secret: false, consent: false, url: '/api/app/files/' + 'x'.repeat(32) }));
    const html = mount(FileView, { props: { session, file: file('p.png'), images: imagesOf(reader('text/html')) }, global, attachTo: document.body });
    await flushPromises();
    expect(html.attributes('data-file-shown')).toBe('card');
    const picture = mount(FileView, { props: { session, file: file('p.png'), images: imagesOf(reader('image/png')) }, global, attachTo: document.body });
    await flushPromises();
    expect(picture.get('img').attributes('src')).toBe('blob:one');
    picture.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:one');
  });
});

describe('the files beside a chat', () => {
  it('keeps one tab of preview, and the tabs while the column is away', async () => {
    const session = fakeSession({});
    const mountIt = (wanted?: { pane: string; stay: boolean }) => mount(ExplorerColumn, { props: { session, context: CONTEXT, images: imagesOf(), wanted }, global, attachTo: document.body });
    const view = mountIt({ pane: pane('a.md'), stay: false });
    await flushPromises();
    expect(view.get('[data-file-view]').attributes('data-file-view')).toBe('a.md');
    await view.get('[data-explorer-tree]').trigger('click');
    await view.get('[data-tree-row="src"]').trigger('click');
    await flushPromises();
    await view.get('[data-tree-row="src/App.php"]').trigger('click');
    expect(view.findAll('[data-explorer-tab]').map(e => e.attributes('data-explorer-tab'))).toEqual([pane('src/App.php')]);
    view.unmount();
    expect(mountIt().findAll('[data-explorer-tab]')).toHaveLength(1);
  });

  it('closes a tab to its neighbour', () => {
    const tabs = createFileTabs();
    tabs.open('a', true);
    tabs.open('b', true);
    tabs.open('c', false);
    tabs.open('c', false);
    expect(tabs.preview.value).toBeNull();
    tabs.show('b');
    tabs.close('b');
    expect(tabs.active.value).toBe('c');
    tabs.close('c');
    tabs.close('a');
    expect(tabs.active.value).toBeNull();
  });
});
