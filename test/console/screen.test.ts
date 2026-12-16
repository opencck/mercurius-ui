import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { createImages } from '../../src/app/images.js';
import { createPlace } from '../../src/app/place.js';
import ConsoleScreen from '../../src/console/ConsoleScreen.vue';
import ConsoleTab from '../../src/console/ConsoleTab.vue';
import { chatsLoaded } from '../../src/state/index.js';
import { preset } from '../../src/console/layout.js';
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

  it('gives a new console a number no chat of the project has, also one in the archive', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { title: 'Console 8' }), chat('ws:c2', { title: 'Notes' }), chat('ws:c3', { title: 'Console 9', archived: true }), chat('ws:c4', { title: 'Console 30', project: 3 })], pages: {} });
    const view = screen(session);
    await flushPromises();
    await view.get('[data-console-new]').trigger('click');
    await flushPromises();
    expect(session.calls.createChat).toHaveBeenCalledWith('private', 'Console 10', null);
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
