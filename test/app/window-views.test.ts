// spec: brief/client-app.md#окна-приложения (main repository) — the views in a window: tabs of chats, consoles moved
import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { createImages } from '../../src/app/images.js';
import { menuFor } from '../../src/app/context-menu.js';
import { createAppWindow, TAB_TYPE, type WindowChannel, type WindowHost } from '../../src/app/windows.js';
import ChatScreen from '../../src/chat/ChatScreen.vue';
import ConsoleScreen from '../../src/console/ConsoleScreen.vue';
import { useLang } from '../../src/i18n.js';
import type { AppWindowRecord } from '../../src/protocol/windows.js';
import { memoryStorage } from '../../src/settings/index.js';
import { chatsLoaded, projectsLoaded, windowKept, windowRemoved, windowsLoaded } from '../../src/state/index.js';
import { chat, fakeSession, message } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));
const rec = (id: string, chats: string[], o: Partial<AppWindowRecord> = {}): AppWindowRecord => ({ id, view: 'chat', project: null, chats, active: chats.at(-1) ?? null, place: null, ...o });

function host(id: string): WindowHost {
  return {
    id, places: false, dragOut: false,
    open: vi.fn(), focus: vi.fn(), close: vi.fn(),
    pointer: () => Promise.resolve(null), place: () => Promise.resolve(null), setPlace: vi.fn(), onMoved: () => () => {},
    closeOther: vi.fn(), onClosed: () => () => {},
  };
}
const posted: unknown[] = [];
const channel: WindowChannel = { post: s => posted.push(s), listen: () => () => {} };

function session(items: AppWindowRecord[]) {
  const s = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Release' })], features: ['windows', 'marks', 'project'], pages: { 'ws:c1': [message('m1')], 'ws:c2': [message('m2')] } });
  s.state.value = windowsLoaded(s.state.value, 'main', items);
  Object.assign(s, {
    putWindow: vi.fn((w: AppWindowRecord) => {
      s.state.value = windowKept(s.state.value, 'main', w);
      return Promise.resolve(w);
    }),
    removeWindow: vi.fn((id: string) => {
      s.state.value = windowRemoved(s.state.value, 'main', id);
      return Promise.resolve(true);
    }),
  });
  return s;
}

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
  posted.length = 0;
});

describe('the chat view in a window', () => {
  it('opens chats as tabs, closes a tab to the one before it, and offers a new window in the menu of a tab', async () => {
    const s = session([rec('main', [])]);
    const win = createAppWindow({ session: s, host: host('main'), view: 'chat', channel, storage: memoryStorage() });
    const view = mount(ChatScreen, { props: { session: s, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), win }, global, attachTo: document.body });
    await flushPromises();
    await view.get('[data-chat="ws:c1"]').trigger('click');
    await flushPromises();
    await view.get('[data-chat="ws:c2"]').trigger('click');
    await flushPromises();
    expect(view.findAll('[data-chat-tab]').map(t => t.attributes('data-chat-tab'))).toEqual(['ws:c1', 'ws:c2']);
    expect(view.get('[data-chat-tab="ws:c2"]').attributes('aria-selected')).toBe('true');

    const menu = menuFor(view.get('[data-chat-tab="ws:c1"]').element, null, { edit: null, openLink: null, copyText: () => undefined });
    expect(menu.flat().map(i => i.label)).toContain('Open in a new window');

    await view.get('[data-chat-tab-close="ws:c2"]').trigger('click');
    await flushPromises();
    expect(win.self.value).toMatchObject({ chats: ['ws:c1'], active: 'ws:c1' });
    expect(view.get('[data-chat-tab="ws:c1"]').attributes('aria-selected')).toBe('true');
    win.dispose();
    view.unmount();
  });

  it('shows no tab for a panel of the console the window keeps with its chats', async () => {
    // spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — a panel is a pane of the console, not a chat
    const s = session([rec('main', ['skills:project:1', 'ws:c1'])]);
    const win = createAppWindow({ session: s, host: host('main'), view: 'chat', channel, storage: memoryStorage() });
    const view = mount(ChatScreen, { props: { session: s, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), win }, global, attachTo: document.body });
    await flushPromises();
    expect(view.findAll('[data-chat-tab]').map(t => t.attributes('data-chat-tab'))).toEqual(['ws:c1']);
    win.dispose();
    view.unmount();
  });

  it('opens a chat, not the panel the console was left on', async () => {
    const s = session([rec('main', ['machines:project:1', 'ws:c1'], { active: 'machines:project:1' })]);
    const win = createAppWindow({ session: s, host: host('main'), view: 'chat', channel, storage: memoryStorage() });
    const view = mount(ChatScreen, { props: { session: s, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), win }, global, attachTo: document.body });
    await flushPromises();
    expect(view.get('[data-chat-tab="ws:c1"]').attributes('aria-selected')).toBe('true');
    expect(view.text()).not.toContain('machines:project:1');
    win.dispose();
    view.unmount();
  });

  it('opens a chat another window shows as a tab here too', async () => {
    const s = session([rec('main', []), rec('w2', ['ws:c1'], { view: 'console' })]);
    const win = createAppWindow({ session: s, host: host('main'), view: 'chat', channel, storage: memoryStorage() });
    const view = mount(ChatScreen, { props: { session: s, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), win }, global, attachTo: document.body });
    await flushPromises();
    await view.get('[data-chat="ws:c1"]').trigger('click');
    await flushPromises();
    expect(win.self.value.chats).toEqual(['ws:c1']);
    expect(s.agent.value.windows.items.find(w => w.id === 'w2')?.chats).toEqual(['ws:c1']);
    win.dispose();
    view.unmount();
  });

  it('takes a tab of another window let go over the chat', async () => {
    const s = session([rec('main', ['ws:c1']), rec('w2', ['ws:c2'])]);
    const win = createAppWindow({ session: s, host: host('main'), view: 'chat', channel, storage: memoryStorage() });
    const view = mount(ChatScreen, { props: { session: s, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), win }, global, attachTo: document.body });
    await flushPromises();
    const data = { types: [TAB_TYPE, 'text/plain'], getData: (k: string) => (k === TAB_TYPE ? JSON.stringify({ chat: 'ws:c2', from: 'w2' }) : ''), dropEffect: 'none' };
    const area = view.get('[data-chat-tabs]').element.parentElement!;
    area.dispatchEvent(Object.assign(new Event('dragover', { bubbles: true, cancelable: true }), { dataTransfer: data }));
    await flushPromises();
    expect(view.find('[data-window-drop]').exists()).toBe(true);
    area.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: data }));
    await flushPromises();
    expect(win.self.value).toMatchObject({ chats: ['ws:c1', 'ws:c2'], active: 'ws:c2' });
    expect(posted).toContainEqual({ kind: 'taken', chat: 'ws:c2', from: 'w2', to: 'main' });
    win.dispose();
    view.unmount();
  });
});

describe('the console view in a window', () => {
  it('another window names its project and offers no other; it takes the project of its record read after it opened', async () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const items = [rec('main', [], { project: 3 }), rec('w2', ['ws:c1'], { view: 'console', project: 3 })];
    const s = session([]);
    s.state.value = projectsLoaded(chatsLoaded(s.state.value, 'main', [chat('ws:c1', { title: 'Notes', project: 3 })]), 'main', [{ id: 3, name: 'Cartoons' } as never]);
    s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...s.state.value.agents.main!, windows: { items: [], loaded: false, stale: 0 } } } };
    const show = async (id: string) => {
      const win = createAppWindow({ session: s, host: host(id), view: 'console', channel, storage: memoryStorage() });
      const storage = memoryStorage();
      const view = mount(ConsoleScreen, { props: { session: s, images, openLink: () => undefined, drafts: createDrafts(storage), history: createInputHistory(storage), win }, global, attachTo: document.body });
      await flushPromises();
      return { win, view };
    };
    const { win, view } = await show('w2');
    s.state.value = windowsLoaded(s.state.value, 'main', items);
    await flushPromises();
    expect(win.self.value.project).toBe(3);
    expect(s.calls.layout.mock.calls.every(c => c[0] === 3 && c[1] === 'w2'), 'no layout of another project is read').toBe(true);
    expect(view.findAll('[role="tab"]').map(t => t.attributes('data-console-tab-chat'))).toEqual(['ws:c1']);
    expect(view.find('[data-console-project]').exists()).toBe(false);
    expect(view.get('[data-console-project-name]').text()).toBe('Cartoons');
    win.dispose();
    view.unmount();

    const first = await show('main');
    expect(first.view.find('[data-console-project]').exists(), 'the first window chooses').toBe(true);
    first.win.dispose();
    first.view.unmount();
  });

  it('reads the layout of its window, starts with its tabs and lets a console taken elsewhere go', async () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const s = session([rec('main', []), rec('w2', ['ws:c1', 'ws:c2'], { view: 'console' })]);
    const win = createAppWindow({ session: s, host: host('w2'), view: 'console', channel, storage: memoryStorage() });
    const storage = memoryStorage();
    const view = mount(ConsoleScreen, { props: { session: s, images, openLink: () => undefined, drafts: createDrafts(storage), history: createInputHistory(storage), win }, global, attachTo: document.body });
    await flushPromises();
    expect(s.calls.layout).toHaveBeenCalledWith(null, 'w2');
    expect(view.findAll('[role="tab"]').map(t => t.attributes('data-console-tab-chat'))).toEqual(['ws:c1', 'ws:c2']);

    // another window took the console of ws:c1 (a drop there)
    win.release('ws:c1');
    await flushPromises();
    expect(view.findAll('[role="tab"]').map(t => t.attributes('data-console-tab-chat'))).toEqual(['ws:c2']);
    win.dispose();
    view.unmount();
  });
});
