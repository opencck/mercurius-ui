import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { createImages } from '../../src/app/images.js';
import ConsoleScreen from '../../src/console/ConsoleScreen.vue';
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

function screen(session = fakeSession({ chats: [chat('ws:c1', { title: 'Notes' })], pages: {} })) {
  const storage = memoryStorage();
  return mount(ConsoleScreen, { props: { session, images, openLink: () => undefined, drafts: createDrafts(storage), history: createInputHistory(storage) }, global, attachTo: document.body });
}

describe('the console view on a narrow screen', () => {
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
