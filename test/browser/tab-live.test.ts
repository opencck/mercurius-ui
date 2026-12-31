import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BrowserTabsList from '../../src/browser/BrowserTabsList.vue';
import type { BrowserAsk, BrowserEvent, BrowserFrame, BrowserLive } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const live = (o: Partial<BrowserLive> = {}): BrowserLive => ({
  url: 'https://shop.example/login', title: 'Вход', loading: false, crashed: false, windows: [{ n: 1, url: 'https://shop.example/', title: 'Магазин', current: true }],
  viewers: [{ who: 'Аня', control: false }], ask: null, cursor: 'text', keyboard: false, agent: null, download: null, ...o,
});
const AT = { context: 'member:1', profile: 'shop', id: 'a1' };

/** A tab opened by a link, with the frames the test gives. */
async function opened(first: BrowserLive) {
  const session = fakeSession({ chats: [], features: ['browser.tabs', 'browser.control'] });
  session.calls.browserTabs.mockResolvedValue({ context: 'member:1', note: '', items: [{
    id: 'a1', name: 'main', profile: 'shop', holder: 'chat:7', who: '', watch: true, handoff: true, idleMinutes: 0, url: first.url, title: first.title, actions: ['close'],
    steps: [{ op: 'human', ago: 1, host: 'shop.example', state: 'done', who: 'Вера', acts: ['click', 'type'] }],
  }] });
  let give: (f: BrowserFrame) => void = () => undefined;
  let n = 0;
  session.calls.browserFrame.mockImplementation(() => (n++ === 0
    ? Promise.resolve({ n: 1, jpeg: 'AAAA', hash: 'h1', state: first, text: '' })
    : new Promise<BrowserFrame>((r) => { give = r; })));
  const download = vi.fn();
  const w = mount(BrowserTabsList, { props: { session, context: 'member:1', start: 'a1', download }, attachTo: document.body });
  await flushPromises();
  const view = w.get('[data-tab-view]').element as HTMLElement;
  (view.firstElementChild as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 900, right: 1280, bottom: 900, x: 0, y: 0, toJSON: () => '' });
  const next = async (state: BrowserLive): Promise<void> => {
    give({ n: 1, jpeg: null, hash: 'h' + String(Math.random()), state, text: '' });
    await flushPromises();
  };
  const sent = async (): Promise<BrowserEvent[]> => {
    await vi.waitFor(() => expect(session.calls.browserInput).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 40));
    return session.calls.browserInput.mock.calls.flatMap(c => c[1]);
  };
  return { session, w, next, sent, download };
}

afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/internet.md#управление-вкладкой (main repository)
describe('a tab a person acts in', () => {
  it('opens by its name too, and is shown whole in the pane', async () => {
    const { w } = await opened(live());
    expect(w.get('[data-tab-view]').attributes('style')).toContain('100cqh');
    await w.get('[data-browser-back]').trigger('click');
    expect(w.find('[data-tab-view]').exists()).toBe(false);
    await w.get('[data-browser-open-title]').trigger('click');
    await flushPromises();
    expect(w.find('[data-tab-live]').exists()).toBe(true);
  });

  it('is watched without control till a press, which goes to the page', async () => {
    const { session, w, sent } = await opened(live());
    expect(session.calls.browserFrame.mock.calls[0]!.slice(0, 3)).toEqual([AT, expect.stringMatching(/^[a-z0-9]+$/), false]);
    expect(w.get('[data-tab-view] img').attributes('src')).toBe('data:image/jpeg;base64,AAAA');
    expect(w.get('[data-browser-steps]').text()).toContain('Вера: presses, typing');
    await w.get('[data-tab-view]').trigger('mousedown', { button: 0, clientX: 640, clientY: 450, detail: 1 });
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: 640, clientY: 450, detail: 1 }));
    const keys = w.get('[data-tab-keys]');
    expect(document.activeElement).toBe(keys.element);
    await keys.trigger('keydown', { key: 'п', code: 'KeyG' });
    await keys.trigger('keyup', { key: 'п', code: 'KeyG' });
    expect(await sent()).toEqual([
      { type: 'mouse', kind: 'down', x: 640, y: 450, button: 'left', clicks: 1, mods: 0 }, { type: 'mouse', kind: 'up', x: 640, y: 450, button: 'left', clicks: 1, mods: 0 },
      { type: 'key', kind: 'down', key: 'п', code: 'KeyG', mods: 0 }, { type: 'key', kind: 'up', key: 'п', code: 'KeyG', mods: 0 },
    ]);
    expect(session.calls.browserFrame.mock.calls.at(-1)![2], 'the server knows of the control').toBe(true);
    await keys.trigger('keydown', { key: 'Escape', code: 'Escape', shiftKey: true });
    expect(w.find('[data-tab-control]').exists()).toBe(false);
    w.unmount();
  });

  it('lets go of the keys held when the field loses the keyboard', async () => {
    const { w, sent } = await opened(live());
    await w.get('[data-tab-take]').trigger('click');
    await w.get('[data-tab-keys]').trigger('keydown', { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    await w.get('[data-tab-keys]').trigger('blur');
    expect((await sent()).map(e => (e.type === 'key' ? e.kind : e.type))).toEqual(['down', 'up']);
    w.unmount();
  });

  // spec: brief/internet.md#окна-страницы-и-браузера (main repository)
  it('asks the person what the page asks, and shows its words as text', async () => {
    const ask = (a: BrowserAsk): BrowserLive => live({ ask: a });
    const { session, w, next } = await opened(ask({ kind: 'dialog', id: 'q1', type: 'confirm', message: '<b>Удалить?</b>', value: '' }));
    expect(w.get('[data-ask-message]').text()).toBe('<b>Удалить?</b>');
    await w.get('[data-ask-cancel]').trigger('click');
    await flushPromises();
    expect(session.calls.browserAnswer).toHaveBeenLastCalledWith(AT, 'q1', { ok: false });
    expect(w.find('[data-tab-ask]').exists()).toBe(false);

    await next(ask({ kind: 'auth', id: 'q2', origin: 'https://intra.example', realm: 'Офис' }));
    await w.get('input[data-ask-user], [data-ask-user] input').setValue('anna');
    await w.get('input[data-ask-password], [data-ask-password] input').setValue('test-only');
    await w.get('[data-tab-ask]').trigger('submit');
    await flushPromises();
    expect(session.calls.browserAnswer).toHaveBeenLastCalledWith(AT, 'q2', { ok: true, user: 'anna', password: 'test-only' });

    await next(ask({ kind: 'field', id: 'q3', type: 'select', label: 'Город', value: '0', min: '', max: '', step: '', options: [{ value: '0', text: 'Омск', disabled: false }, { value: '1', text: 'Томск', disabled: false }] }));
    await w.get('[data-ask-option="1"]').trigger('click');
    await flushPromises();
    expect(session.calls.browserAnswer).toHaveBeenLastCalledWith(AT, 'q3', { ok: true, value: '1' });

    await next(ask({ kind: 'file', id: 'q4', multiple: false, accept: '.pdf' }));
    const input = w.get('[data-ask-file]').element as HTMLInputElement;
    const file = new File(['abc'], 'cv.pdf');
    Object.defineProperty(input, 'files', { value: [file] });
    await w.get('[data-ask-file]').trigger('change');
    await flushPromises();
    expect(session.calls.browserFiles.mock.calls[0]!.slice(0, 3)).toEqual([AT, 'q4', [file]]);
    expect(w.find('[data-tab-ask]').exists()).toBe(false);
    w.unmount();
  });

  // spec: brief/internet.md#окна-вкладки (main repository)
  it('goes to an address, turns the windows and saves what the page downloaded', async () => {
    const { session, w, download } = await opened(live({
      windows: [{ n: 1, url: '', title: 'Магазин', current: false }, { n: 2, url: '', title: 'Вход', current: true }], download: { guid: 'b0-1', name: 'чек.pdf', size: 2048, done: true },
    }));
    await w.get('[data-browser-address]').setValue('ya.ru');
    w.get('[data-browser-address]').element.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flushPromises();
    expect(session.calls.browserGo).toHaveBeenLastCalledWith(AT, 'open', 'https://ya.ru');
    await w.get('[data-tab-window="1"]').trigger('click');
    await w.get('[data-tab-window-close="2"]').trigger('click');
    expect(session.calls.browserWindow.mock.calls).toEqual([[AT, 'switch', 1], [AT, 'close', 2]]);
    await w.get('[data-tab-save]').trigger('click');
    expect(download).toHaveBeenCalledWith('tab!member:1!shop!a1', { name: 'чек.pdf', size: 2048, mime: null, file: 'b0-1' });
    w.unmount();
  });
});
