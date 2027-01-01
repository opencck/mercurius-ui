import { forgetHotkeys } from '../../src/app/hotkeys.js';
import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { canGoBack, goBack } from '../../src/app/guards.js';
import { createImages } from '../../src/app/images.js';
import { createPlace } from '../../src/app/place.js';
import ConsoleScreen from '../../src/console/ConsoleScreen.vue';
import ConsoleTab from '../../src/console/ConsoleTab.vue';
import { chatsLoaded, noticeReceived } from '../../src/state/index.js';
import { preset } from '../../src/console/layout.js';
import { editsOf } from '../../src/files/edits.js';
import { useLang } from '../../src/i18n.js';
import { memoryStorage } from '../../src/settings/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));

// a narrow window: the consoles are tabs, there is no tiling to drive in jsdom
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

function screen(session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} }), at: { project?: number } = {}) {
  const storage = memoryStorage();
  const place = createPlace(storage);
  place.set({ shown: null, project: at.project ?? null });
  return mount(ConsoleScreen, { props: { session, images, openLink: () => undefined, drafts: createDrafts(storage), history: createInputHistory(storage), place }, global, attachTo: document.body });
}

/** Opens a chat through the menu of chats. */
async function open(view: ReturnType<typeof screen>, id: string): Promise<void> {
  await view.get('[data-console-chats]').trigger('click');
  await flushPromises();
  document.body.querySelector<HTMLElement>(`[data-chats-item="${id}"]`)!.click();
  await flushPromises();
}

/** What the panes of the layout written last show. */
const chatsWritten = (session: ReturnType<typeof fakeSession>): string[] | undefined =>
  (session.calls.putLayout.mock.calls.at(-1)?.[1] as { panes: { chat: string }[] } | undefined)?.panes.map(p => p.chat);

/** Opens a panel through the menu of panels. */
async function openPanel(view: ReturnType<typeof screen>, kind: string): Promise<void> {
  await view.get('[data-console-panels]').trigger('click');
  await flushPromises();
  document.body.querySelector<HTMLElement>(`[data-console-panel="${kind}"]`)!.click();
  await flushPromises();
}

describe('the files of a project in the consoles', () => {
  it('opens a file in one tab of preview, keeps the one asked for again, and goes back to the tree', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {}, features: ['explorer'] });
    const view = screen(session);
    await flushPromises();
    await openPanel(view, 'files');
    const tabs = (): string[] => view.findAll('[data-console-tab-chat]').map(e => e.text());
    await view.get('[data-tree-row="a.md"]').trigger('click');
    await flushPromises();
    expect(tabs()).toEqual(expect.arrayContaining(['Files', 'a.md']));
    expect(view.get('[data-file-view]').attributes('data-file-view')).toBe('a.md');
    expect(canGoBack.value).toBe(true);
    goBack();
    await flushPromises();
    await view.get('[data-tree-row=".env"]').trigger('click');
    await flushPromises();
    expect(tabs()).not.toContain('a.md');
    expect(view.get('[data-file-card]').text()).toContain('Secrets');
    goBack();
    await flushPromises();
    await view.get('[data-file-tree]').trigger('keydown', { key: 'Enter' });
    await flushPromises();
    goBack();
    await flushPromises();
    await view.get('[data-tree-row="a.md"]').trigger('click');
    await flushPromises();
    expect(tabs()).toEqual(expect.arrayContaining(['.env', 'a.md']));
    // another name of the file: the same tab, and still the one of preview
    const source = /file:text:(.+):\/a\.md/.exec(JSON.stringify(view.findAllComponents({ name: 'PanelView' }).map((p): unknown => p.props('chat'))))![1]!;
    editsOf(session).moved(source, 'a.md', 'b.md');
    await flushPromises();
    expect(tabs()).toEqual(expect.arrayContaining(['.env', 'b.md']));
    expect(tabs()).not.toContain('a.md');
    expect(view.get('[data-file-view]').attributes('data-file-view')).toBe('b.md');
    view.unmount();
  });

  it('are made larger by the keys and the wheel as a console, each pane by itself', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {}, features: ['explorer'] });
    const view = screen(session);
    await flushPromises();
    await openPanel(view, 'files');
    const zoom = (): string | undefined => view.get('[data-pane]').attributes('data-zoom');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Equal', key: '+', ctrlKey: true, cancelable: true }));
    await flushPromises();
    expect(zoom()).toBe('110');
    expect((view.get('[data-pane]').element as HTMLElement).style.zoom).toBe('1.1');
    const wheel = new WheelEvent('wheel', { deltaY: -10, bubbles: true, cancelable: true });
    // the test environment gives a wheel event no modifiers
    Object.defineProperty(wheel, 'ctrlKey', { value: true });
    Object.defineProperty(wheel, 'timeStamp', { value: 1e6 });
    view.get('[data-tree-row="a.md"]').element.dispatchEvent(wheel);
    await flushPromises();
    expect(zoom()).toBe('125');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit0', key: '0', ctrlKey: true, cancelable: true }));
    await flushPromises();
    expect(zoom()).toBeUndefined();
    view.unmount();
  });

  it('is not offered by a server without it', async () => {
    const view = screen();
    await flushPromises();
    await view.get('[data-console-panels]').trigger('click');
    await flushPromises();
    expect(document.body.querySelector('[data-console-panel="files"]')).toBeNull();
    view.unmount();
  });
});

describe('the tab of a console in the tiling', () => {
  it('edits the title on a double click and closes the pane', async () => {
    const view = mount(ConsoleTab, { props: { title: 'Console 6', canRename: true }, global, attachTo: document.body });
    await view.get('[data-console-tab-title]').trigger('dblclick');
    await view.get('input').setValue('Deploy');
    await view.get('input').trigger('keydown', { key: 'Enter' });
    expect(view.emitted('rename')).toEqual([['Deploy']]);
    await view.get('[data-console-tab-close]').trigger('click');
    expect(view.emitted('close')).toHaveLength(1);
  });

  it('shows the new title of a chat renamed elsewhere, and offers no edit for the private chat', async () => {
    const view = mount(ConsoleTab, { props: { title: 'Private chat', canRename: false }, global });
    await view.get('[data-console-tab-title]').trigger('dblclick');
    expect(view.find('input').exists()).toBe(false);
    await view.setProps({ title: 'Renamed' });
    expect(view.text()).toContain('Renamed');
  });
});

// spec: brief/client-app.md#раскладка-панелей (main repository)
describe('the layout of a wide screen', () => {
  const kinds = ['files', 'commits', 'jobs', 'daemons', 'subagents', 'machines', 'browser', 'skills', 'mcp'];
  const features = ['explorer', 'explorer.history', 'jobs', 'daemons', 'subagents', 'machines', 'browser.tabs'];
  /** a server that keeps the layouts of the projects */
  function keeping() {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c3', { title: 'Site', project: 3 })], pages: {}, features });
    const kept = new Map<number | null, Record<string, unknown>>();
    session.calls.layout.mockImplementation(project => Promise.resolve({ layout: kept.get(project) ?? {}, version: 1, dropped: [] }));
    session.calls.putLayout.mockImplementation((project, layout) => {
      kept.set(project, layout);
      return Promise.resolve(1);
    });
    return { session, kept };
  }
  const shown = (kept: Map<number | null, Record<string, unknown>>, project: number | null) => ((kept.get(project)?.panes ?? []) as { chat: string }[]).map(p => p.chat);
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  });

  it('is written when the view is left at once, and shows every kind of panel again', async () => {
    const { session, kept } = keeping();
    const view = screen(session, { project: 3 });
    await flushPromises();
    for (const kind of kinds) {
      await openPanel(view, kind);
    }
    expect(session.calls.putLayout, 'a moment did not pass yet').not.toHaveBeenCalled();
    view.unmount();
    await flushPromises();
    const all = ['ws:c3', ...kinds.map(k => k + ':project:3')];
    expect(shown(kept, 3)).toEqual(all);
    const again = screen(session, { project: 3 });
    await flushPromises();
    expect(again.findAll('[data-pane]').map(p => p.attributes('data-pane')).sort()).toEqual(all.slice(1).sort());
    again.unmount();
  });

  it('is not written empty when the view, its tiling or its project goes', async () => {
    vi.useFakeTimers();
    const { session, kept } = keeping();
    const view = screen(session, { project: 3 });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(2000);
    await openPanel(view, 'commits');
    await vi.advanceTimersByTimeAsync(2000);
    expect(shown(kept, 3)).toEqual(['ws:c3', 'commits:project:3']);
    session.calls.putLayout.mockClear();
    view.unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(session.calls.putLayout).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('is written when the page goes', async () => {
    const { session, kept } = keeping();
    const view = screen(session, { project: 3 });
    await flushPromises();
    await openPanel(view, 'commits');
    window.dispatchEvent(new Event('pagehide'));
    expect(shown(kept, 3)).toEqual(['ws:c3', 'commits:project:3']);
    view.unmount();
  });
});

describe('the console view on a narrow screen', () => {
  it('renames a console on its tab, and the tab follows the title of the chat', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Console 6' })], pages: {} });
    session.calls.layout.mockResolvedValueOnce({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = screen(session);
    await flushPromises();
    await view.get('[data-console-tab-chat="ws:c1"]').trigger('dblclick');
    const input = view.get('[data-console-renaming="ws:c1"] input');
    await input.setValue('Logs');
    await input.trigger('keydown', { key: 'Enter' });
    expect(session.calls.renameChat).toHaveBeenCalledWith('ws:c1', 'Logs');
    session.set(s => chatsLoaded(s, 'main', [chat('ws:c1', { title: 'Logs' })]));
    await flushPromises();
    expect(view.get('[data-console-tab-chat="ws:c1"]').text()).toBe('Logs');
    view.unmount();
  });

  it('reads the projects itself: a device that opens on the console view has not seen the chat view', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} });
    const view = screen(session);
    await flushPromises();
    expect(session.calls.refreshProjects).toHaveBeenCalled();
    view.unmount();
  });

  // spec: brief/client-app.md#вид-консоль (main repository) — меню чатов
  it('keeps the private chat in the menu of chats: without a project its console opens again after it was closed', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = screen(session);
    await flushPromises();
    expect(view.find('[data-console-tab-chat="ws:p5"]').exists(), 'its console is not in the layout').toBe(false);
    await open(view, 'ws:p5');
    await flushPromises();
    expect(view.get('[role="tab"][aria-selected="true"]').attributes('data-console-tab-chat')).toBe('ws:p5');
    expect(session.calls.createChat, 'the private chat is opened, not made').not.toHaveBeenCalled();
    view.unmount();
  });

  // spec: brief/client-app.md#вид-консоль (main repository) — меню чатов
  it('opens the private chat in a project too, but starts and arranges a project with its own chats', async () => {
    const session = fakeSession({
      projects: [{ id: 3, name: 'Site', goal: '', status: 'active', access: 'own' }],
      chats: [chat('ws:c1', { title: 'Notes', project: 3 })],
      pages: {},
    });
    const view = screen(session, { project: 3 });
    await flushPromises();
    expect(view.findAll('[data-console-tab-chat]').map(x => x.attributes('data-console-tab-chat'))).toEqual(['ws:c1']);
    await open(view, 'ws:p5');
    await flushPromises();
    const tab = view.get('[role="tab"][aria-selected="true"]');
    expect(tab.attributes('data-console-tab-chat')).toBe('ws:p5');
    expect(tab.find('[data-console-tab-mark]').exists(), 'marked as the private chat').toBe(true);
    expect(session.calls.putLayout.mock.calls.at(-1)?.[0], 'kept with the project').toBe(3);
    view.unmount();
  });

  it('opens a place of a messenger from the menu, with its mark on the tab', async () => {
    const session = fakeSession({
      projects: [{ id: 3, name: 'Site', goal: '', status: 'active', access: 'own' }],
      chats: [
        chat('ws:c1', { title: 'Notes', project: 3 }),
        chat('telegram:-1001', { kind: 'place', messenger: 'telegram', title: 'Team group', project: 3 }),
        chat('slack:C1', { kind: 'place', messenger: 'slack', title: 'dev', project: 3 }),
      ],
      pages: {},
    });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = screen(session, { project: 3 });
    await flushPromises();
    expect(view.find('[data-console-tab-chat="ws:c1"] [data-console-tab-mark]').exists(), 'a chat of the app needs no mark').toBe(false);
    await open(view, 'telegram:-1001');
    await flushPromises();
    const tab = view.get('[role="tab"][aria-selected="true"]');
    expect(tab.attributes('data-console-tab-chat')).toBe('telegram:-1001');
    expect(tab.find('[data-console-tab-mark="telegram"]').exists()).toBe(true);
    view.unmount();
  });

  it('deletes the chat of the console on screen after a question, and its tab goes', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Plans' })], pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('columns', ['ws:c1', 'ws:c2']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = screen(session);
    await flushPromises();
    await view.get('[data-console-palette]').trigger('click');
    await flushPromises();
    [...document.body.querySelectorAll<HTMLElement>('[data-console-palette-list] button')].find(b => b.textContent?.includes('Delete — Notes'))!.click();
    await flushPromises();
    expect(session.calls.deleteChat).not.toHaveBeenCalled();
    document.body.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.deleteChat).toHaveBeenCalledWith('ws:c1');
    session.set(s => chatsLoaded(s, 'main', [chat('ws:c2', { title: 'Plans' })]));
    await flushPromises();
    expect(view.get('[data-console-tabs]').text()).toBe('Plans');
    view.unmount();
  });

  it('shows the layout of the server as tabs and writes nothing just for showing it', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 3, dropped: [] });
    const view = screen(session);
    await flushPromises();
    expect(view.get('[data-console-tabs]').text()).toBe('Notes');
    expect(session.calls.putLayout).not.toHaveBeenCalled();
    view.unmount();
  });

  it('writes nothing over the layout of the server after a failed read', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} });
    session.calls.layout.mockResolvedValue(null);
    const view = screen(session);
    await flushPromises();
    document.body.querySelector<HTMLElement>('[data-console-palette]')!.click();
    await flushPromises();
    [...document.body.querySelectorAll<HTMLElement>('[data-console-palette-list] button')].find(b => b.textContent?.includes('Notes'))?.click();
    await flushPromises();
    expect(session.calls.putLayout).not.toHaveBeenCalled();
    view.unmount();
  });

  it('opens a chat from the palette as a new tab and keeps it in the layout', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Plans' })], pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 3, dropped: [] });
    const view = screen(session);
    await flushPromises();
    document.body.querySelector<HTMLElement>('[data-console-palette]')!.click();
    await flushPromises();
    [...document.body.querySelectorAll<HTMLElement>('[data-console-palette-list] button')].find(b => b.textContent?.includes('Plans'))?.click();
    await flushPromises();
    expect(view.get('[data-console-tabs]').text()).toContain('Plans');
    const written = session.calls.putLayout.mock.calls[0]?.[1] as { panes: { chat: string }[] } | undefined;
    expect(written?.panes.map(p => p.chat)).toEqual(['ws:c1', 'ws:c2']);
    view.unmount();
  });

  // spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
  it('opens a panel of jobs without a project and keeps it when the list of chats changes', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {}, features: ['jobs'] });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 3, dropped: [] });
    const view = screen(session);
    await flushPromises();
    await openPanel(view, 'jobs');
    await flushPromises();
    expect(view.find('[data-jobs]').exists()).toBe(true);
    const written = session.calls.putLayout.mock.calls[0]?.[1] as { panes: { chat: string }[] } | undefined;
    expect(written?.panes.map(p => p.chat)).toEqual(['ws:c1', 'jobs:member:5']);
    session.set(s => chatsLoaded(s, 'main', [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Plans' })]));
    await flushPromises();
    expect(view.find('[data-jobs]').exists(), 'a panel of jobs is no chat that left the list').toBe(true);
    view.unmount();
  });

  it('keeps a panel opened while the layout is read: it joins the layout read', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {}, features: ['jobs'] });
    let answer: (v: { layout: Record<string, unknown>; version: number; dropped: string[] }) => void = () => undefined;
    session.calls.layout.mockReturnValueOnce(new Promise((resolve) => {
      answer = resolve;
    }));
    const view = screen(session);
    await flushPromises();
    await openPanel(view, 'jobs');
    answer({ layout: preset('one', ['ws:c1']), version: 3, dropped: [] });
    await flushPromises();
    expect(view.find('[data-jobs]').exists()).toBe(true);
    const written = session.calls.putLayout.mock.calls.at(-1)?.[1] as { panes: { chat: string }[] } | undefined;
    expect(written?.panes.map(p => p.chat)).toEqual(['ws:c1', 'jobs:member:5']);
    view.unmount();
  });

  // spec: brief/client-app.md#раскладка-панелей (main repository)
  it('writes the layout again after a refusal, and does not take it for kept', async () => {
    vi.useFakeTimers();
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {}, features: ['jobs'] });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    session.calls.putLayout.mockResolvedValueOnce(null);
    const view = screen(session);
    await flushPromises();
    await openPanel(view, 'jobs');
    expect(session.calls.putLayout).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(session.calls.putLayout).toHaveBeenCalledTimes(2);
    expect(chatsWritten(session)).toEqual(['ws:c1', 'jobs:member:5']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.calls.putLayout, 'kept: no more of it').toHaveBeenCalledTimes(2);
    view.unmount();
    vi.useRealTimers();
  });

  it('reads the layout again after a refusal: what was arranged comes back, with what was opened meanwhile', async () => {
    vi.useFakeTimers();
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Plans' })], pages: {}, features: ['jobs', 'daemons'] });
    session.calls.layout.mockResolvedValue({ layout: preset('columns', ['ws:c2', 'jobs:member:5']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    session.calls.layout.mockResolvedValueOnce(null);
    const view = screen(session);
    await flushPromises();
    expect(view.find('[data-jobs]').exists()).toBe(false);
    await openPanel(view, 'daemons');
    expect(session.calls.putLayout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(chatsWritten(session)).toEqual(['ws:c2', 'jobs:member:5', 'daemons:member:5']);
    view.unmount();
    vi.useRealTimers();
  });

  it('opens the jobs of the project in a project', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes', project: 3 })], pages: {}, features: ['jobs'] });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 3, dropped: [] });
    const view = screen(session, { project: 3 });
    await flushPromises();
    await openPanel(view, 'jobs');
    await flushPromises();
    expect(view.get('[data-jobs]').attributes('data-jobs-context')).toBe('project:3');
    // the switch of the context stands below the list, as the line under the input of a console
    const frame = view.get('[data-panel-frame="jobs"]');
    expect(frame.element.lastElementChild?.hasAttribute('data-panel-status')).toBe(true);
    // one look, so one height, of the line under a panel and under a console (console.test.ts)
    expect(frame.get('[data-panel-status]').classes()).toContain('m-pane-foot');
    expect(frame.find('[data-panel-status] [data-context-button]').exists() || frame.find('[data-panel-status] button').exists()).toBe(true);
    await view.get('[data-console-panels]').trigger('click');
    await flushPromises();
    expect(document.body.querySelector('[data-console-panel-open="jobs"]'), 'an open kind is marked in the menu').not.toBeNull();
    view.unmount();
  });

  it('orders its bar: the project, a new console, the chats, the panels — the layout and the commands at the far edge', async () => {
    const view = screen(fakeSession({ chats: [chat('ws:c1')] }));
    await flushPromises();
    const bar = view.get('[data-console-bar]');
    const order = ['[data-console-project]', '[data-console-new]', '[data-console-chats]', '[data-console-panels]', '[data-console-layouts]', '[data-console-palette]']
      .map(sel => bar.findAll('*').findIndex(n => n.element.matches(sel)));
    expect(order.every(i => i >= 0), JSON.stringify(order)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(bar.get('[data-console-bar-end]').find('[data-console-layouts]').exists()).toBe(true);
    expect(bar.get('[data-console-bar-end]').find('[data-console-palette]').exists()).toBe(true);
    expect(bar.text(), 'the keys are in the management, not in the bar').not.toContain('Ctrl+Alt');
    expect(bar.get('[data-console-palette]').attributes('title')).toContain('Ctrl+K');
    view.unmount();
  });

  it('does what a key of the device says: a changed key works and the old one is free', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')] });
    globalThis.localStorage.setItem('mercurius.hotkeys', JSON.stringify({ palette: ['Ctrl+Shift+KeyP'] }));
    forgetHotkeys();
    const view = screen(session);
    await flushPromises();
    const key = (code: string, init: KeyboardEventInit): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { code, cancelable: true, ...init });
      Object.defineProperty(e, 'getModifierState', { value: () => false });
      window.dispatchEvent(e);
      return e;
    };
    expect(key('KeyK', { ctrlKey: true }).defaultPrevented, 'the old key is the browser\'s again').toBe(false);
    expect(key('KeyP', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
    await flushPromises();
    expect(document.body.querySelector('[data-console-palette-list]'), 'the palette is open').not.toBeNull();
    expect(view.get('[data-console-palette]').attributes('title')).toContain('Ctrl+Shift+P');
    view.unmount();
    globalThis.localStorage.removeItem('mercurius.hotkeys');
    forgetHotkeys();
  });

  it('gives a new console a number no chat of the project has, also one in the archive', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Console 8' }), chat('ws:c2', { title: 'Notes' }), chat('ws:c3', { title: 'Console 9', archived: true }), chat('ws:c4', { title: 'Console 30', project: 3 })], pages: {} });
    const view = screen(session);
    await flushPromises();
    await view.get('[data-console-new]').trigger('click');
    await flushPromises();
    expect(session.calls.createChat).toHaveBeenCalledWith('private', 'Console 10', null);
    view.unmount();
  });

  // spec: brief/client-app.md#раскладка-панелей (main repository) — масштаб панели
  it('sizes the console on screen with Ctrl and the keys or the wheel, each console its own, and keeps it in the layout', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Plans' })], pages: {} });
    const kept = { ...preset('columns', ['ws:c1', 'ws:c2']) };
    kept.panes = [kept.panes[0]!, { ...kept.panes[1]!, zoom: 150 }];
    session.calls.layout.mockResolvedValue({ layout: kept as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = screen(session);
    await flushPromises();
    const size = (): string => view.get('[data-console]').attributes('data-zoom') ?? '';
    const key = (code: string, init: KeyboardEventInit = { ctrlKey: true }): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
      Object.defineProperty(e, 'getModifierState', { value: () => false });
      window.dispatchEvent(e);
      return e;
    };
    expect(size(), 'the first console has its usual size').toBe('');
    expect(view.find('[data-console-zoom]').exists()).toBe(false);

    expect(key('Equal').defaultPrevented, 'the page is not zoomed').toBe(true);
    key('NumpadAdd');
    await flushPromises();
    expect(size()).toBe('125');
    expect(view.get('[data-console-zoom]').text()).toBe('125%');
    const written = session.calls.putLayout.mock.calls.at(-1)?.[1] as { panes: { chat: string; zoom?: number }[] };
    expect(written.panes.map(p => [p.chat, p.zoom])).toEqual([['ws:c1', 125], ['ws:c2', 150]]);

    key('Minus');
    await flushPromises();
    expect(size()).toBe('110');
    expect(key('Minus', { ctrlKey: true, altKey: true }).defaultPrevented, 'Ctrl+Alt+− is a new console below').toBe(true);
    expect(size()).toBe('110');
    await view.get('[data-console-zoom]').trigger('click');
    expect(size()).toBe('');

    const wheel = (deltaY: number, timeStamp: number): WheelEvent => {
      const e = new WheelEvent('wheel', { deltaY, ctrlKey: true, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: timeStamp });
      // the test environment gives a wheel event no modifiers
      Object.defineProperty(e, 'ctrlKey', { value: true });
      view.get('[data-console-feed]').element.dispatchEvent(e);
      return e;
    };
    expect(wheel(-100, 1000).defaultPrevented).toBe(true);
    wheel(-100, 1010);
    await flushPromises();
    expect(size(), 'a fast wheel takes one step').toBe('110');
    wheel(100, 2000);
    await flushPromises();
    expect(size()).toBe('');

    await view.get('[data-console-tab-chat="ws:c2"]').trigger('click');
    await flushPromises();
    expect(size(), 'the other console came with its own size').toBe('150');
    key('Digit0');
    await flushPromises();
    expect(size()).toBe('');
    view.unmount();
  });

  it('does not take its own write for a change of another device: the notice comes before the answer', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('one', ['ws:c1']) as unknown as Record<string, unknown>, version: 3, dropped: [] });
    // the server tells every device of the member, the writing one too, before it answers the write
    session.calls.putLayout.mockImplementation(() => {
      session.set(s => noticeReceived(s, 'main', { type: 'layout.changed', project: null, version: 4, window: 'main' }));
      return Promise.resolve(4);
    });
    const view = screen(session);
    await flushPromises();
    const node = view.get('[data-console]').element;
    const ctrl = new KeyboardEvent('keydown', { code: 'Equal', ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(ctrl, 'getModifierState', { value: () => false });
    window.dispatchEvent(ctrl);
    await flushPromises();
    expect(session.calls.putLayout).toHaveBeenCalledTimes(1);
    expect(session.calls.layout, 'the layout is not read again').toHaveBeenCalledTimes(1);
    expect(view.get('[data-console]').element, 'the console stays as it is').toBe(node);

    session.set(s => noticeReceived(s, 'main', { type: 'layout.changed', project: null, version: 9, window: 'main' }));
    await flushPromises();
    expect(session.calls.layout, 'a change of another device is taken').toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('takes AltGr for a character, not for a new console', async () => {
    const session = fakeSession({ chats: [chat('ws:c1')], pages: {} });
    const view = screen(session);
    await flushPromises();
    const altGr = new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, altKey: true, bubbles: true });
    Object.defineProperty(altGr, 'getModifierState', { value: (k: string) => k === 'AltGraph' });
    window.dispatchEvent(altGr);
    await flushPromises();
    expect(session.calls.createChat).not.toHaveBeenCalled();
    // jsdom counts Ctrl+Alt as AltGr: the shortcut itself says it is not
    const shortcut = new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, altKey: true, bubbles: true });
    Object.defineProperty(shortcut, 'getModifierState', { value: () => false });
    window.dispatchEvent(shortcut);
    await flushPromises();
    expect(session.calls.createChat).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
