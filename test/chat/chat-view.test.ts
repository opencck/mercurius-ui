import { createViewer } from '../../src/app/viewer.js';
import { flushPromises, mount } from '@vue/test-utils';
import UPopover from '@nuxt/ui/components/Popover.vue';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { canGoBack, goBack } from '../../src/app/guards.js';
import { createDrafts } from '../../src/app/drafts.js';
import { createImages, MAX_VIDEO } from '../../src/app/images.js';
import ChatComposer from '../../src/chat/ChatComposer.vue';
import ChatFeed from '../../src/chat/ChatFeed.vue';
import ChatHeader from '../../src/chat/ChatHeader.vue';
import ModelList from '../../src/chat/ModelList.vue';
import ModelMenu from '../../src/chat/ModelMenu.vue';
import ChatScreen from '../../src/chat/ChatScreen.vue';
import ChatSidebar from '../../src/chat/ChatSidebar.vue';
import ProjectPage from '../../src/chat/ProjectPage.vue';
import { useLang } from '../../src/i18n.js';
import { memoryStorage } from '../../src/settings/index.js';
import { eventReceived, projectNews } from '../../src/state/index.js';
import { chat, fakeSession, message, status } from './fake-session.js';

const global = { plugins: [ui] };
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));
const body = () => document.body;

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
  // the open nodes of the list are kept on the device when the server keeps none
  localStorage.clear();
});

describe('the sidebar', () => {
  const projects = [{ id: 2, name: 'Site', goal: '', status: 'active', access: 'write' }];
  const chats = [
    chat('ws:p5'),
    chat('ws:c1', { title: 'Notes', unread: 4 }),
    chat('ws:c2', { title: 'Release', kind: 'shared', project: 2, pinned: true }),
    chat('telegram:-1', { title: 'Team', kind: 'place', messenger: 'telegram', project: 2, canWrite: false }),
  ];

  it('shows the private chat, pinned chats, unread and projects, and opens what is clicked', async () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: 'ws:c1', activeProject: null }, global });
    expect(view.get('[data-chat-personal]').text()).toContain('Private chat');
    expect(view.get('[data-pinned]').text()).toContain('Release');
    expect(view.get('[data-chat="ws:c1"] [data-unread]').text()).toBe('4');
    expect(view.find('[data-chat="ws:p5"]').exists()).toBe(false);
    await view.get('[data-node="project:2"]').trigger('click');
    await view.get('[data-chat="telegram:-1"]').trigger('click');
    await view.get('[data-project="2"]').trigger('click');
    await view.get('[data-chat-personal]').trigger('click');
    expect(view.emitted('open')).toEqual([['telegram:-1'], ['ws:p5']]);
    expect(view.emitted('project')).toEqual([[2]]);
  });

  it('filters by the search', async () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global });
    await view.get('input[data-chat-search]').setValue('team');
    expect(view.findAll('[data-chat]').map(b => b.attributes('data-chat'))).toEqual(['telegram:-1']);
    await view.get('input[data-chat-search]').setValue('zzz');
    expect(view.text()).toContain('Nothing found.');
  });

  it('creates a chat from its dialog and opens it', async () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global, attachTo: body() });
    await view.get('[data-new-chat]').trigger('click');
    await flushPromises();
    const title = body().querySelector<HTMLInputElement>('[data-chat-title] input, input[data-chat-title]')!;
    title.value = 'Plans';
    title.dispatchEvent(new Event('input'));
    await nextTick();
    body().querySelector<HTMLElement>('[data-chat-create-ok]')!.click();
    await flushPromises();
    expect(session.calls.createChat).toHaveBeenCalledWith('private', 'Plans', null);
    expect(view.emitted('open')).toEqual([['ws:c99']]);
  });

  it('chooses several chats with Ctrl and Shift and deletes them after asking', async () => {
    const many = [chat('ws:c1', { title: 'One', lastMessageAt: '2026-12-15T03:00:00Z' }), chat('ws:c3', { title: 'Two', lastMessageAt: '2026-12-15T02:00:00Z' }), chat('ws:c4', { title: 'Three', lastMessageAt: '2026-12-15T01:00:00Z' }), chats[3]!];
    const session = fakeSession({ chats: many, projects });
    const view = mount(ChatSidebar, { props: { session, active: 'ws:c3', activeProject: null }, global, attachTo: body() });
    await view.get('[data-node="project:2"]').trigger('click');
    await view.get('[data-chat="ws:c1"]').trigger('click', { ctrlKey: true });
    await view.get('[data-chat="ws:c4"]').trigger('click', { shiftKey: true });
    await view.get('[data-chat="telegram:-1"]').trigger('click', { ctrlKey: true });
    expect(view.get('[data-selection-count]').text()).toBe('Selected: 3');
    expect(view.findAll('[data-selected]')).toHaveLength(3);
    expect(view.emitted('open')).toBeUndefined();
    await view.get('[data-chat="ws:c1"]').trigger('keydown', { key: 'Delete' });
    await flushPromises();
    expect(body().textContent).toContain('«One», «Two», «Three»');
    body().querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.deleteChats).toHaveBeenCalledWith(['ws:c1', 'ws:c3', 'ws:c4']);
    expect(view.emitted('open')).toEqual([['ws:p5']]);
    expect(view.find('[data-selection-bar]').exists()).toBe(false);
    view.unmount();
  });

  it('drops the choice on a plain click, on Esc and on a new search', async () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global });
    await view.get('[data-chat="ws:c1"]').trigger('click', { ctrlKey: true });
    await view.get('[data-chat="ws:c1"]').trigger('keydown', { key: 'Escape' });
    expect(view.find('[data-selection-bar]').exists()).toBe(false);
    await view.get('[data-chat="ws:c1"]').trigger('click', { ctrlKey: true });
    await view.get('input[data-chat-search]').setValue('n');
    expect(view.find('[data-selection-bar]').exists()).toBe(false);
    await view.get('input[data-chat-search]').setValue('');
    await view.get('[data-chat="ws:c1"]').trigger('click', { ctrlKey: true });
    await view.get('[data-chat="ws:c2"]').trigger('click');
    expect(view.find('[data-selection-bar]').exists()).toBe(false);
    expect(view.emitted('open')).toEqual([['ws:c2']]);
  });

  it('renames a chat of the app in place on a double click, and not a place of a messenger', async () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global, attachTo: body() });
    await view.get('[data-chat="ws:c1"]').trigger('dblclick');
    const input = view.get('[data-chat-editing="ws:c1"] input');
    await input.setValue('Diary');
    await input.trigger('keydown', { key: 'Enter' });
    expect(session.calls.renameChat).toHaveBeenCalledWith('ws:c1', 'Diary');
    expect(view.find('[data-chat-editing]').exists()).toBe(false);
    await view.get('[data-node="project:2"]').trigger('click');
    await view.get('[data-chat="telegram:-1"]').trigger('dblclick');
    expect(view.find('[data-chat-editing]').exists()).toBe(false);
    await view.get('[data-chat="ws:c1"]').trigger('dblclick', { ctrlKey: true });
    expect(view.find('[data-chat-editing]').exists()).toBe(false);
    view.unmount();
  });

  it('folds projects, tells what a folded one holds, and opens one by its arrow or the arrow keys', async () => {
    const session = fakeSession({ chats: [...chats, chat('ws:c7', { title: 'Plan', kind: 'shared', project: 2, unread: 2 })], projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global });
    expect(view.find('[data-chat="ws:c7"]').exists()).toBe(false);
    expect(view.get('[data-node-summary="project:2"]').text()).toContain('2');
    expect(view.get('[data-node="project:2"]').attributes('aria-expanded')).toBe('false');
    await view.get('[data-node="project:2"]').trigger('keydown', { key: 'ArrowRight' });
    expect(view.find('[data-chat="ws:c7"]').exists()).toBe(true);
    expect(view.find('[data-node-summary="project:2"]').exists()).toBe(false);
    await view.get('[data-node="project:2"]').trigger('keydown', { key: 'ArrowLeft' });
    expect(view.find('[data-chat="ws:c7"]').exists()).toBe(false);
    await view.get('[data-node="none"]').trigger('click');
    expect(view.find('[data-chat="ws:c1"]').exists()).toBe(false);
    view.unmount();
    expect(JSON.parse(localStorage.getItem('mercurius.sidebar.nodes') ?? '{}')).toEqual({ 'project:2': false, none: false });
  });

  it('shows the project of the chat on screen open', () => {
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: 'telegram:-1', activeProject: null }, global });
    expect(view.find('[data-chat="telegram:-1"]').exists()).toBe(true);
  });

  // spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository)
  it('marks a project with news, creates one and deletes one from its menu', async () => {
    const { menuFor } = await import('../../src/app/context-menu.js');
    const session = fakeSession({ projects: [{ id: 2, name: 'Site', goal: '', status: 'active', access: 'own' }], features: ['project', 'projects.edit'] });
    session.set(s => projectNews(s, 'main', 2));
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global, attachTo: document.body });
    expect(view.find('[data-group="2"] [data-node-news]').exists()).toBe(true);
    const menu = menuFor(view.get('[data-project="2"]').element, null, { edit: null, openLink: null, copyText: () => undefined });
    expect(menu.map(s => s.map(i => i.label))).toEqual([['Open'], ['Delete the project']]);
    menu[1]![0]!.run();
    await flushPromises();
    document.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.deleteProject).toHaveBeenCalledWith(2, 'Site');
    await view.get('[data-new-project]').trigger('click');
    await flushPromises();
    const input = document.querySelector<HTMLInputElement>('[data-prompt-input]')!;
    input.value = 'Garden';
    input.dispatchEvent(new Event('input'));
    await flushPromises();
    document.querySelector<HTMLElement>('[data-prompt-ok]')!.click();
    await flushPromises();
    expect(view.emitted('project')).toEqual([[9]]);
    view.unmount();
  });

  it('offers rename, archive and delete on the right button of a chat, and the chosen ones together', async () => {
    const { menuFor } = await import('../../src/app/context-menu.js');
    const session = fakeSession({ chats, projects });
    const view = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global, attachTo: body() });
    const env = { edit: null, openLink: null, copyText: () => undefined };
    const row = view.get('[data-chat="ws:c1"]').element;
    expect(menuFor(row, null, env).map(s => s.map(i => i.label))).toEqual([['Open', 'Rename'], ['To the archive'], ['Delete']]);
    menuFor(row, null, env)[0]![1]!.run();
    await nextTick();
    expect(view.find('[data-chat-editing="ws:c1"]').exists()).toBe(true);
    await view.get('[data-node="project:2"]').trigger('click');
    expect(menuFor(view.get('[data-chat="telegram:-1"]').element, null, env).map(s => s.map(i => i.label))).toEqual([['Open']]);
    view.unmount();
  });

  it('says there are no chats yet', () => {
    const view = mount(ChatSidebar, { props: { session: fakeSession(), active: null, activeProject: null }, global });
    expect(view.find('[data-no-chats]').exists()).toBe(true);
  });
});

describe('the feed', () => {
  const props = (over: Record<string, unknown> = {}) => ({ chat: 'ws:c1', group: true, canWrite: true, buttons: false, images, viewer: createViewer(), openLink: () => undefined, download: null, ...over });

  it('names the authors in a group, quotes a reply and offers to reply', async () => {
    const session = fakeSession({
      chats: [chat('ws:c1', { kind: 'shared', project: 2 })],
      pages: { 'ws:c1': [message('m1', { author: 'person', member: 7, name: 'Bob', text: 'Hi all' }), message('m2', { replyTo: 'm1', text: 'Hello Bob' }), message('m3', { author: 'person', member: 5, name: 'Ann', text: 'mine' })] },
    });
    const view = mount(ChatFeed, { props: { session, ...props() }, global });
    const items = view.findAll('[data-message]');
    expect(items[0]!.text()).toContain('Bob');
    expect(items[1]!.get('[data-quote]').text()).toContain('Hi all');
    expect(items[2]!.text()).not.toContain('Ann');
    await items[0]!.get('[data-reply]').trigger('click');
    expect(view.emitted('reply')?.[0]?.[0]).toMatchObject({ id: 'm1' });
  });

  it('offers the way to the latest messages when its window let the newest go, and hides the answer being written', async () => {
    const { WINDOW, pageReceived, eventReceived } = await import('../../src/state/index.js');
    const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ ...message(`m${from + i}`, { text: `text ${from + i}` }), row: from + i }));
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': rows(101, WINDOW) } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global });
    expect(view.find('[data-latest]').exists()).toBe(false);
    session.state.value = pageReceived(session.state.value, 'main', 'ws:c1', { items: rows(1, 100), next: null }, true);
    session.state.value = eventReceived(session.state.value, 'main', { chat: 'ws:c1', seq: 1, type: 'stream.start', stream: 's', text: 'writing' });
    session.state.value = eventReceived(session.state.value, 'main', { chat: 'ws:c1', seq: 2, type: 'message', message: message('new', { at: null }) });
    await nextTick();
    expect(view.get('[data-latest]').text()).toContain('1');
    expect(view.find('[data-draft]').exists()).toBe(false);
    await view.get('[data-latest]').trigger('click');
    expect(session.calls.latest).toHaveBeenCalledWith('ws:c1');
  });

  it('shows a message of a person that is JSON as a block of code, and other words as written', () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [
      message('m1', { author: 'person', member: 5, name: 'Ann', text: '{"a":1,"b":[2]}' }), message('m2', { author: 'person', member: 5, name: 'Ann', text: 'see {"a":1}' }),
    ] } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global });
    const items = view.findAll('[data-message]');
    expect(items[0]!.get('[data-code-lang]').attributes('data-code-lang')).toBe('json');
    expect(items[0]!.findAll('.m-code-line')).toHaveLength(6);
    expect(items[1]!.find('[data-code-lang]').exists()).toBe(false);
    expect(items[1]!.text()).toContain('see {"a":1}');
  });

  it('offers reply and copy on the right button of a message', async () => {
    const { menuFor } = await import('../../src/app/context-menu.js');
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { text: 'Hello' })] } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global, attachTo: document.body });
    const bubble = view.get('[data-message-id="m1"]').element;
    const sections = menuFor(bubble, null, { edit: null, openLink: null, copyText: () => undefined });
    expect(sections.map(s => s.map(i => i.label))).toEqual([['Reply', 'Copy the message']]);
    sections[0]![0]!.run();
    expect(view.emitted('reply')?.[0]?.[0]).toMatchObject({ id: 'm1' });
    view.unmount();
  });

  it('replies with the quote of the piece selected in a message, and shows the quote of a reply', async () => {
    const { menuFor } = await import('../../src/app/context-menu.js');
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { text: 'First step, second step' }), message('m2', { author: 'person', member: 7, name: 'Bob', text: 'why?', replyTo: 'm1', quote: 'second step' })] } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global, attachTo: document.body });
    expect(view.get('[data-message-id="m2"] [data-quote-piece]').text()).toBe('«second step»');
    const text = view.get('[data-message-id="m1"] [data-message-text]').element;
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const sections = menuFor(text, window.getSelection(), { edit: null, openLink: null, copyText: () => undefined });
    expect(sections[0]!.map(i => i.label), 'the selected text is copied first').toEqual(['Copy']);
    expect(sections[1]!.map(i => i.label)).toEqual(['Reply with the quote', 'Reply', 'Copy the message']);
    sections[1]![0]!.run();
    expect(view.emitted('reply')?.[0]).toEqual([expect.objectContaining({ id: 'm1' }), 'First step, second step']);
    window.getSelection()!.removeAllRanges();
    view.unmount();
  });

  it('folds the steps of a turn into one line and draws the answer being written', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    session.set(s => ({ ...s }));
    const ev = (seq: number, payload: object) => ({ chat: 'ws:c1', seq, ...payload });
    const { eventReceived } = await import('../../src/state/index.js');
    session.set(s => eventReceived(s, 'main', ev(1, { type: 'stream.start', stream: 's1', text: 'Work' }) as never));
    session.set(s => eventReceived(s, 'main', ev(2, { type: 'stream.step', stream: 's1', step: 't1', title: 'read_file(a.md)', state: 'running' }) as never));
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global });
    expect(view.get('[data-draft]').text()).toContain('read_file(a.md)');
    expect(view.get('[data-draft]').text()).toContain('Steps: 1');
    session.set(s => eventReceived(s, 'main', ev(3, { type: 'stream.step', stream: 's1', step: 't1', title: 'read_file(a.md)', state: 'done' }) as never));
    session.set(s => eventReceived(s, 'main', ev(4, { type: 'stream.stop', stream: 's1', text: 'Done', message: 'm9' }) as never));
    await nextTick();
    expect(view.find('[data-draft]').exists()).toBe(false);
    expect(view.get('[data-message-id="m9"] [data-chat-steps-summary]').text()).toBe('1 steps done');
  });

  const info = (over: object = {}) => ({ tool: 'write_file', kind: 'edit', target: 'src/a.ts', note: '+12 −3', reason: '', group: '', fold: false, approved: false, detail: 7, ...over });
  const step = (id: string, over: object = {}) => ({ id, title: id, state: 'done' as const, info: info(over) });

  it('counts the steps in one line, gives a card to what changed something, and opens both in the panel', async () => {
    const steps = [step('r', { tool: 'read_file', kind: 'read', group: 'read', fold: true }), step('w', { group: 'tool:write_file' }), { ...step('x', { tool: 'run_command', kind: 'command', group: 'command', note: 'exit 1' }), state: 'failed' as const }];
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { steps })] } });
    const given = props({ group: false });
    const open = vi.spyOn(given.viewer, 'open');
    const view = mount(ChatFeed, { props: { session, ...given }, global });
    expect(view.find('details').exists()).toBe(false);
    expect(view.get('[data-chat-steps-summary]').text()).toContain('Read 1');
    expect(view.get('[data-chat-steps-failed]').text()).toContain('1');
    expect(view.findAll('[data-chat-step]').map(c => c.attributes('data-chat-step'))).toEqual(['w', 'x']);
    expect(view.get('[data-chat-step="w"]').text()).toContain('write_file(src/a.ts)');
    await view.get('[data-chat-steps-summary]').trigger('click');
    await view.get('[data-chat-step="w"]').trigger('click');
    expect(open.mock.calls.map(c => c[0])).toEqual([
      { kind: 'steps', chat: 'ws:c1', message: 'm1', stream: null, focus: null }, { kind: 'steps', chat: 'ws:c1', message: 'm1', stream: null, focus: 'w' },
    ]);
    expect(session.calls.stepDetail, 'a card reads nothing').not.toHaveBeenCalled();
  });

  it('shows five cards of many, and the beginning of long code', async () => {
    const steps = Array.from({ length: 7 }, (_, i) => step('s' + String(i)));
    const text = '```ts\n' + Array.from({ length: 80 }, (_, i) => 'const a' + String(i) + ' = 1;').join('\n') + '\n```';
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { steps, text })] } });
    const given = props({ group: false });
    const view = mount(ChatFeed, { props: { session, ...given }, global });
    expect(view.findAll('[data-chat-step]')).toHaveLength(5);
    expect(view.get('[data-chat-steps-more]').text()).toContain('2');
    expect(view.findAll('.m-code-line')).toHaveLength(30);
    expect(view.get('[data-code-whole]').text()).toBe('Show all 80 lines');
    await view.get('[data-code-whole]').trigger('click');
    expect(given.viewer.target.value).toMatchObject({ kind: 'code', chat: 'ws:c1', lang: 'ts' });
    expect(view.findAll('.m-code-line'), 'the feed stays as it was').toHaveLength(30);
  });

  it('plays a video in the message: nothing is loaded until asked, and one it cannot play is still saved', async () => {
    const clip = { name: 'a.mp4', mime: 'video/mp4', size: 10, file: 'f1', kind: 'video', duration: 15 };
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { files: [clip] })] } });
    const fetched = vi.fn(() => Promise.resolve(new Blob(['x'], { type: 'video/mp4' })));
    const download = vi.fn();
    const given = props({ group: false, download, images: createImages(() => Promise.resolve('/t'), fetched, { make: () => 'blob:v', revoke: () => undefined }) });
    const view = mount(ChatFeed, { props: { session, ...given }, global });
    expect(view.find('video').exists()).toBe(false);
    expect(view.get('[data-video]').text()).toContain('0:15');
    expect(fetched).not.toHaveBeenCalled();
    await view.get('[data-video-play]').trigger('click');
    await flushPromises();
    expect(view.get('video').attributes()).toMatchObject({ src: 'blob:v', controls: '' });
    await view.get('[data-chat-file]').trigger('click');
    expect(given.viewer.target.value).toMatchObject({ kind: 'file', file: { name: 'a.mp4' } });
    await view.get('video').trigger('error');
    expect(view.find('video').exists()).toBe(false);
    expect(view.get('[data-video]').text()).toContain('cannot be played');
    await view.get('[data-chat-download]').trigger('click');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('plays a video by parts from the agent, whatever its size, and goes on after a broken connection', async () => {
    const clip = { name: 'film.mp4', mime: 'video/mp4', size: 1_900_000_000, file: 'f1', kind: 'video' };
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { files: [clip] })] } });
    const fetched = vi.fn(() => Promise.resolve(null));
    let n = 0;
    const images = createImages(() => Promise.resolve('/t'), fetched, undefined, () => Promise.resolve('https://a.example/s' + String(++n)));
    const view = mount(ChatFeed, { props: { session, ...props({ group: false, images }) }, global });
    await view.get('[data-video-play]').trigger('click');
    await flushPromises();
    expect(view.get('video').attributes('src')).toBe('https://a.example/s1');
    expect(fetched).not.toHaveBeenCalled();

    const el = view.get('video').element as HTMLVideoElement;
    let time = 61;
    Object.defineProperty(el, 'currentTime', { configurable: true, get: () => time, set: (v: number) => { time = v; } });
    await view.get('video').trigger('error');
    await flushPromises();
    expect(view.get('video').attributes('src')).toBe('https://a.example/s2');
    time = 0;
    await view.get('video').trigger('loadedmetadata');
    expect(time, 'from the same place').toBe(61);
    time = 0;
    await view.get('video').trigger('error');
    expect(view.get('[data-video]').text(), 'one that never played is of a kind the browser cannot').toContain('cannot be played');
  });

  it('says why a video does not play: not kept by the agent, too big, or of a kind the browser cannot', async () => {
    const clip = (name: string, over: object) => ({ name, mime: 'video/mp4', size: 10, file: 'f-' + name, kind: 'video', ...over });
    const files = [clip('kept.mp4', { size: 20_343_706 }), clip('gone.mp4', { file: null, size: 23_009_968 }), clip('film.mp4', { size: MAX_VIDEO + 1 })];
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { files })] } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global });
    const [kept, gone, film] = view.findAll('[data-video]');
    expect(kept!.get('[data-video-play]').attributes('disabled')).toBeUndefined();
    expect(gone!.text()).toContain('not kept here');
    expect(gone!.find('[data-chat-download]').exists()).toBe(false);
    await film!.get('[data-video-play]').trigger('click');
    await flushPromises();
    expect(film!.text(), 'an older server gives no parts of it').toContain('too big');
  });

  it('opens a text file in the panel and only names one it cannot show', async () => {
    const f = (name: string, over: object = {}) => ({ name, mime: null, size: 10, file: 'f-' + name, kind: 'document', ...over });
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { files: [f('a.ts'), f('a.bin'), f('x', { kind: 'sticker' })] })] } });
    const given = props({ group: false });
    const view = mount(ChatFeed, { props: { session, ...given }, global });
    expect(view.findAll('[data-chat-file]')).toHaveLength(1);
    expect(view.text()).toContain('attachment: sticker');
    await view.get('[data-chat-file]').trigger('click');
    expect(given.viewer.target.value).toMatchObject({ kind: 'file', file: { name: 'a.ts' } });
  });

  it('keeps only the messages near the view in the page, however long the chat', () => {
    const long = Array.from({ length: 2000 }, (_, i) => message('m' + String(i), { text: 'line ' + String(i) }));
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': long } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global });
    const drawn = view.findAll('[data-message]').length;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(60);
  });

  it('stays at the end of a chat while the heights of its messages are measured', async () => {
    const long = Array.from({ length: 50 }, (_, i) => message('m' + String(i)));
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': long } });
    const view = mount(ChatFeed, { props: { session, ...props({ group: false }) }, global, attachTo: document.body });
    const el = view.get('[data-chat-feed]').element as HTMLElement;
    let height = 5000;
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height });
    el.scrollTop = 0;
    // the measured messages are taller than the guess: the total grows
    height = 9000;
    session.set(s => ({ ...s }));
    for (const row of view.findAll('[data-message]').slice(0, 3)) {
      Object.defineProperty(row.element, 'offsetHeight', { configurable: true, value: 400 });
      Object.defineProperty(row.element, 'getBoundingClientRect', { configurable: true, value: () => ({ height: 400, width: 600, top: 0, left: 0, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => ({}) }) });
    }
    await view.setProps({ group: true });
    await nextTick();
    expect(el.scrollTop).toBe(9000);
    view.unmount();
  });

  it('says a chat is empty', () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [] } });
    const view = mount(ChatFeed, { props: { session, ...props() }, global });
    expect(view.find('[data-no-messages]').exists()).toBe(true);
  });
});

describe('the input', () => {
  const mountComposer = (session = fakeSession({ chats: [chat('ws:c1')] }), over: Record<string, unknown> = {}) =>
    mount(ChatComposer, { props: { session, chat: 'ws:c1', item: chat('ws:c1'), replyTo: null, drafts: createDrafts(memoryStorage()), ...over }, global });

  it('sends on Enter, keeps Shift+Enter for a new line, and keeps a draft per chat', async () => {
    const session = fakeSession({ chats: [chat('ws:c1'), chat('ws:c2')] });
    const drafts = createDrafts(memoryStorage());
    const view = mountComposer(session, { drafts });
    const input = view.get('textarea[data-input]');
    await input.setValue('half');
    await view.setProps({ chat: 'ws:c2' });
    expect((input.element as HTMLTextAreaElement).value).toBe('');
    await view.setProps({ chat: 'ws:c1' });
    expect((input.element as HTMLTextAreaElement).value).toBe('half');
    await input.trigger('keydown', { key: 'Enter', shiftKey: true });
    expect(session.calls.send).not.toHaveBeenCalled();
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(session.calls.send).toHaveBeenCalledWith('ws:c1', 'half', {});
    expect(drafts.get('ws:c1')).toBe('');
  });

  it('keeps the draft of the chat it moved to when a send with files ends after the move', async () => {
    const session = fakeSession({ chats: [chat('ws:c1'), chat('ws:c2')] });
    let finish: (v: boolean) => void = () => undefined;
    session.calls.send.mockImplementation(() => new Promise<boolean>(r => { finish = r; }) as unknown as boolean);
    const drafts = createDrafts(memoryStorage());
    drafts.set('ws:c2', 'other draft');
    const view = mountComposer(session, { drafts });
    const input = view.get('textarea[data-input]');
    await input.setValue('with a file');
    await view.get('form').trigger('submit');
    await view.setProps({ chat: 'ws:c2' });
    finish(true);
    await flushPromises();
    expect((input.element as HTMLTextAreaElement).value).toBe('other draft');
    expect(drafts.get('ws:c2')).toBe('other draft');
    expect(drafts.get('ws:c1')).toBe('');
  });

  it('gives the suggested message back once the text put by Tab is deleted, and none after a message sent', async () => {
    // spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['suggest'] });
    const view = mountComposer(session);
    const input = view.get<HTMLTextAreaElement>('textarea[data-input]');
    const label = input.element.placeholder;
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    await flushPromises();
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 2, type: 'status', status: 'idle' }));
    await flushPromises();
    for (let i = 0; i < 2; i++) {
      expect(input.element.placeholder).toBe('Yes, go on');
      await input.trigger('keydown', { key: 'Tab' });
      expect(input.element.value).toBe('Yes, go on');
      await input.setValue('');
    }
    await input.setValue('/help');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(input.element.value).toBe('');
    expect(input.element.placeholder).toBe(label);
  });

  it('suggests commands after a slash and takes one with Tab', async () => {
    const view = mountComposer();
    const input = view.get('textarea[data-input]');
    await input.setValue('/mo');
    await flushPromises();
    expect(view.get('[data-suggestions]').text()).toContain('/model');
    expect(view.get('[data-suggestions]').text()).not.toContain('/new');
    await input.trigger('keydown', { key: 'Tab' });
    expect((input.element as HTMLTextAreaElement).value).toBe('/model ');
  });

  it('attaches files within the limit of the agent and sends them', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')] });
    const view = mountComposer(session);
    const files = [new File(['a'], 'a.txt'), new File(['b'], 'b.txt'), new File(['c'], 'c.txt')];
    const picker = view.get('input[type="file"]');
    Object.defineProperty(picker.element, 'files', { value: files, configurable: true });
    await picker.trigger('change');
    expect(view.findAll('[data-attachments] li')).toHaveLength(2);
    expect(view.get('[data-problem]').text()).toBe('At most 2 files in a message.');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(session.calls.send.mock.calls[0]?.[2]).toMatchObject({ files: [{ name: 'a.txt' }, { name: 'b.txt' }] });
  });

  // spec: brief/client-app.md#архив-чатов (main repository)
  it('says an archived chat is in the archive and brings it back', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { archived: true, canManage: true })], pages: { 'ws:c1': [message('m1')] } });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), start: 'ws:c1' }, global });
    await flushPromises();
    expect(view.get('[data-archived]').text()).toContain('archive');
    await view.get('[data-unarchive]').trigger('click');
    expect(session.calls.archiveChat).toHaveBeenCalledWith('ws:c1', false);
    expect(view.get('[data-archive="none"]').text()).toContain('1');
    view.unmount();
  });

  it('takes files dropped on the feed into the input', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1')] } });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), start: 'ws:c1' }, global });
    await flushPromises();
    const dataTransfer = { types: ['Files'], files: [new File(['a'], 'a.txt')], dropEffect: 'none' };
    const feed = view.get('[data-chat-feed]');
    await feed.trigger('dragenter', { dataTransfer });
    expect(view.find('[data-drop-zone]').exists()).toBe(true);
    await feed.trigger('drop', { dataTransfer });
    expect(view.find('[data-drop-zone]').exists()).toBe(false);
    expect(view.get('[data-attachments]').text()).toContain('a.txt');
    view.unmount();
  });

  it('sends a reply with the quote the person selected', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')] });
    const view = mountComposer(session, { replyTo: message('m1', { text: 'First step, second step' }), quote: 'second step' });
    expect(view.get('[data-replying-quote]').text()).toBe('«second step»');
    await view.get('textarea[data-input]').setValue('why?');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(session.calls.send.mock.calls[0]?.[2]).toEqual({ replyTo: 'm1', quote: 'second step' });
  });

  // spec: brief/client-app.md#отзыв-сообщения (main repository)
  it('takes a waiting message into the input, and sends it with what it answered', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['withdraw'], pages: { 'ws:c1': [message('m1', { author: 'person', member: 5, name: 'Ann', text: 'and the tests' })] } });
    session.set(status('ws:c1', 'working'));
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 2, type: 'note', message: 'm1', state: 'waiting' }));
    session.calls.withdraw.mockResolvedValue([{ message: 'm1', text: 'and the tests', replyTo: 'm0', quote: null, files: [], lost: [] }]);
    const view = mountComposer(session, { chat: 'ws:c1', item: chat('ws:c1') });
    expect(view.text(), 'no line over the input').not.toMatch(/wait/i);
    (view.vm as unknown as { recall: (what: 'edit' | 'discard') => void }).recall('edit');
    await flushPromises();
    expect(view.get<HTMLTextAreaElement>('textarea[data-input]').element.value).toBe('and the tests');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(session.calls.send).toHaveBeenCalledWith('ws:c1', 'and the tests', { replyTo: 'm0' });
  });

  it('tells where a message to a place of a messenger goes; its turn is stopped there, one of the app by Esc', async () => {
    const session = fakeSession({ chats: [chat('telegram:-1', { kind: 'place', messenger: 'telegram' })] });
    session.set(status('telegram:-1', 'working'));
    const view = mountComposer(session, { chat: 'telegram:-1', item: chat('telegram:-1', { kind: 'place', messenger: 'telegram' }) });
    expect(view.get('[data-to-messenger]').text()).toBe('Goes to Telegram from the bot, under your name.');
    await view.get('textarea[data-input]').trigger('keydown', { key: 'Escape' });
    expect(session.calls.stopRun).not.toHaveBeenCalled();
    expect(view.find('[data-stop]').exists()).toBe(false);

    const own = fakeSession({ chats: [chat('ws:c1')] });
    own.set(status('ws:c1', 'working'));
    const mine = mountComposer(own, { chat: 'ws:c1', item: chat('ws:c1') });
    expect(mine.find('[data-stop]').exists()).toBe(true);
    await mine.get('textarea[data-input]').trigger('keydown', { key: 'Escape' });
    expect(own.calls.stopRun).toHaveBeenCalledWith('ws:c1');
  });
});

describe('a turn that waits for a decision', () => {
  it('is told in the list and the head of the chat, and can still be stopped', () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Plans' })] });
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 2, type: 'stream.start', stream: 's1', text: 'x' }));
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 3, type: 'status', status: 'waiting' }));
    const list = mount(ChatSidebar, { props: { session, active: null, activeProject: null }, global });
    expect(list.find('[data-chat="ws:c1"] [data-asks]').exists()).toBe(true);
    const head = mount(ChatHeader, { props: { session, chat: 'ws:c1', item: session.agent.value.chats['ws:c1']!, title: 'Plans' }, global });
    expect(head.get('[data-chat-status]').text()).toContain('Waiting for a decision');
  });
});

describe('the head of a chat and the page of a project', () => {
  it('shows the kind, the state, the project and what chat.info gave', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { kind: 'shared', project: 2 })], projects: [{ id: 2, name: 'Site', goal: '', status: 'active', access: 'own' }] });
    session.set(status('ws:c1', 'working'));
    const view = mount(ChatHeader, { props: { session, chat: 'ws:c1', item: session.agent.value.chats['ws:c1']!, title: 'Release' }, global });
    await flushPromises();
    expect(view.get('[data-chat-kind]').text()).toBe('Shared');
    expect(view.get('[data-chat-status]').text()).toContain('Working');
    expect(view.get('[data-chat-project]').text()).toBe('Site');
    expect(view.findAll('[data-chat-detail]').map(d => d.text())).toEqual(['model-x', 'Effort: high', 'Spent today: $0.10']);
    await view.get('[data-members]').trigger('click');
    expect(view.emitted('members')).toHaveLength(1);
  });

  // spec: brief/models.md#модель-чата (main repository)
  it('lets the agent owner pick the model of the chat in its head', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['info', 'model'] });
    const info = { project: null, model: 'a:main', effort: 'high', usage: null, context: null };
    session.calls.chatInfo.mockResolvedValue({ ...info, choice: { model: null, effort: null } });
    const view = mount(ChatHeader, { props: { session, chat: 'ws:c1', item: session.agent.value.chats['ws:c1']!, title: 'Release' }, global });
    await flushPromises();
    expect(view.get('[data-model-menu]').text(), '"Auto" is a mark, not a word').toBe('a:main');
    expect(view.get('[data-model-menu] [data-auto]').attributes('aria-label')).toBe('Auto');
    expect(session.calls.chatModels, 'the list is asked when the menu opens').not.toHaveBeenCalled();

    const menu = view.getComponent(ModelMenu);
    menu.getComponent(UPopover).vm.$emit('update:open', true);
    await flushPromises();
    expect(session.calls.chatModels).toHaveBeenCalledWith('ws:c1');
    const shown = menu.getComponent(ModelList);
    expect(shown.props()).toMatchObject({
      items: [{ model: 'a:main', roles: ['main'] }, { model: 'a:strong', roles: ['main', 'strong'] }],
      choice: null, efforts: ['low', 'high'], effort: null, autoModel: 'a:main', autoEffort: 'high',
    });

    session.calls.chatInfo.mockResolvedValue({ ...info, model: 'a:strong', choice: { model: 'a:strong', effort: null } });
    shown.vm.$emit('model', 'a:strong');
    await flushPromises();
    expect(session.calls.setChatModel).toHaveBeenCalledWith('ws:c1', 'a:strong');
    expect(view.get('[data-model-menu]').text(), 'the head is read again').toBe('a:strong');
    expect(view.find('[data-model-menu] [data-auto]').exists()).toBe(false);
    expect(menu.getComponent(ModelList).props('choice')).toBe('a:strong');

    session.calls.chatInfo.mockResolvedValue({ ...info, choice: { model: null, effort: null } });
    menu.getComponent(ModelList).vm.$emit('model', null);
    await flushPromises();
    expect(session.calls.setChatModel).toHaveBeenLastCalledWith('ws:c1', null);
    expect(view.find('[data-model-menu] [data-auto]').exists()).toBe(true);
    view.unmount();
  });

  // spec: brief/models.md#усилие-чата (main repository)
  it('lets the effort of the chat be picked in the same menu', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['info', 'model'] });
    const info = { project: null, model: 'a:main', effort: 'high', usage: null, context: null };
    session.calls.chatInfo.mockResolvedValue({ ...info, choice: { model: null, effort: null } });
    const view = mount(ChatHeader, { props: { session, chat: 'ws:c1', item: session.agent.value.chats['ws:c1']!, title: 'Release' }, global });
    await flushPromises();
    expect(view.findAll('[data-chat-detail]').map(d => d.text())).toEqual(['a:main', 'Effort: high']);
    expect(view.findAll('[data-chat-detail]')[1]!.find('[data-auto]').exists(), 'the effort of the roles carries the mark').toBe(true);

    const menu = view.getComponent(ModelMenu);
    menu.getComponent(UPopover).vm.$emit('update:open', true);
    await flushPromises();

    session.calls.chatInfo.mockResolvedValue({ ...info, effort: 'low', choice: { model: null, effort: 'low' } });
    menu.getComponent(ModelList).vm.$emit('effort', 'low');
    await flushPromises();
    expect(session.calls.setChatEffort).toHaveBeenCalledWith('ws:c1', 'low');
    expect(view.findAll('[data-chat-detail]').map(d => d.text()), 'the head is read again').toEqual(['a:main', 'Effort: low']);
    expect(view.findAll('[data-chat-detail]')[1]!.find('[data-auto]').exists()).toBe(false);
    expect(menu.getComponent(ModelList).props('effort')).toBe('low');

    menu.getComponent(ModelList).vm.$emit('effort', null);
    await flushPromises();
    expect(session.calls.setChatEffort).toHaveBeenLastCalledWith('ws:c1', null);
    view.unmount();
  });

  it('shows the model as plain words to who may not choose it', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], features: ['info', 'model'] });
    const view = mount(ChatHeader, { props: { session, chat: 'ws:c1', item: session.agent.value.chats['ws:c1']!, title: 'Release' }, global });
    await flushPromises();
    expect(view.find('[data-model-menu]').exists(), 'chat.info told no choice').toBe(false);
    expect(view.findAll('[data-chat-detail]')[0]!.text()).toBe('model-x');
  });

  it('shows the goal, the members, the chats and walks the folder', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { project: 2, title: 'Plans' })], projects: [{ id: 2, name: 'Site', goal: 'Ship it', status: 'active', access: 'own' }] });
    const view = mount(ProjectPage, { props: { session, project: 2 }, global });
    await flushPromises();
    expect(view.get('[data-project-goal]').text()).toBe('Ship it');
    expect(view.get('[data-project-members]').text()).toContain('Bob');
    expect(view.text()).toContain('Plans');
    expect(view.get('[data-project-files]').text()).toContain('2.0 KB');
    await view.get('[data-dir="docs"]').trigger('click');
    expect(session.calls.projectFiles).toHaveBeenLastCalledWith(2, 'docs');
  });
});

describe('the chat view', () => {
  it('opens the chat a link named once it is in the list, and a step back returns to the private chat', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })] });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), start: 'ws:c1' }, global });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:c1');
    expect(view.emitted('started')).toHaveLength(1);
    expect(canGoBack.value).toBe(true);
    goBack();
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:p5');
    expect(canGoBack.value).toBe(false);
    view.unmount();
    const other = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), start: 'ws:c404' }, global });
    await flushPromises();
    expect(other.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:p5');
    other.unmount();
  });

  it('opens the chat a notification named again after the carrier forgot it', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })] });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), start: 'ws:c1' }, global });
    await flushPromises();
    goBack();
    await view.setProps({ start: null });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:p5');
    await view.setProps({ start: 'ws:c1' });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:c1');
    expect(view.emitted('started')).toHaveLength(2);
    view.unmount();
  });

  it('opens the private chat first and a chosen chat then', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: { 'ws:p5': [message('m1', { text: 'Welcome' })] } });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()) }, global });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:p5');
    expect(view.text()).toContain('Welcome');
    await view.get('aside [data-chat="ws:c1"]').trigger('click');
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:c1');
    expect(session.calls.open).toHaveBeenLastCalledWith('ws:c1');
    expect(session.calls.close).toHaveBeenCalledWith('ws:p5');
  });
});

// spec: brief/client-app.md#перенос-картинки-в-другой-чат (main repository)
describe('files dropped on a chat of the list', () => {
  it('open it and wait in its input; a chat one only reads takes nothing', async () => {
    const session = fakeSession({ canAttach: true, chats: [chat('ws:c1'), chat('ws:c2', { canWrite: false })] });
    const view = mount(ChatScreen, { props: { session, images: createImages(() => Promise.resolve('/x'), () => Promise.resolve(null)), openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()) }, global });
    await flushPromises();
    const dataTransfer = { types: ['Files'], files: [new File(['x'], 'a.png', { type: 'image/png' })], dropEffect: 'none' };
    await view.get('[data-chat="ws:c2"]').trigger('drop', { dataTransfer });
    expect(view.find('[data-chat-pane="ws:c2"]').exists()).toBe(false);
    await view.get('[data-chat="ws:c1"]').trigger('dragover', { dataTransfer });
    expect(view.find('[data-chat-sidebar] .ring-2').exists()).toBe(true);
    await view.get('[data-chat="ws:c1"]').trigger('drop', { dataTransfer });
    await flushPromises();
    expect(view.get('[data-chat-pane="ws:c1"] [data-composer]').text()).toContain('a.png');
    expect(session.calls.send).not.toHaveBeenCalled();
    view.unmount();
  });
});
