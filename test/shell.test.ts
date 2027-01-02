import { connectionChanged } from '../src/state/index.js';
import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { h, nextTick } from 'vue';
import AppShell from '../src/components/AppShell.vue';
import SettingsPanel from '../src/components/SettingsPanel.vue';
import { useLang } from '../src/i18n.js';
import { createSettings, memoryStorage, SETTINGS_KEYS } from '../src/settings/index.js';
import { fakeSession } from './chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

describe('AppShell header', () => {
  it('switches between the chat view and the console view', async () => {
    const store = createSettings(memoryStorage());
    const view = mount(AppShell, { props: { server: 'https://agent.example', state: 'online', store }, global });

    expect(view.get('[data-view="chat"]').attributes('aria-pressed')).toBe('true');
    await view.get('[data-view="console"]').trigger('click');

    expect(view.emitted('update:mode')).toEqual([['console']]);
    expect(view.get('[data-view="console"]').attributes('aria-pressed')).toBe('true');
  });

  it('starts from the view at start of the settings', () => {
    const store = createSettings(memoryStorage({ [SETTINGS_KEYS.view]: 'console' }));
    const view = mount(AppShell, { props: { store }, global });

    expect(view.get('[data-view="console"]').attributes('aria-pressed')).toBe('true');
  });

  it('opens the settings and switches the language of the whole shell', async () => {
    const storage = memoryStorage();
    const store = createSettings(storage);
    const view = mount(AppShell, { props: { state: 'online', store }, global, attachTo: document.body });

    await view.get('[data-settings-button]').trigger('click');
    await nextTick();
    const ru = document.body.querySelector<HTMLElement>('[data-setting="lang"][data-value="ru"]');
    expect(ru).not.toBeNull();
    ru?.click();
    await nextTick();

    expect(storage.get(SETTINGS_KEYS.lang)).toBe('ru');
    const signOut = view.find('[data-sign-out]');
    expect(signOut.attributes('aria-label')).toBe('Выйти');
    expect(view.get('[data-shell-state]').text()).toBe("На связи");
    view.unmount();
  });

  // spec: brief/connections.md#причина-потери-связи (main repository)
  it('names a reason of the list beside "no connection" and shows nothing else that stands there', () => {
    const store = createSettings(memoryStorage());
    const badge = (detail: string | null): string => {
      const session = fakeSession({ chats: [] });
      session.set(s => connectionChanged(s, 'main', 'offline', detail ?? undefined));
      return mount(AppShell, { props: { state: 'offline', store, session }, global }).get('[data-shell-state]').text();
    };
    expect(badge('network')).toBe('No connection, trying again… · network');
    expect(badge('connect ECONNREFUSED 10.0.0.1 <b>')).toBe('No connection, trying again…');
    expect(badge(null)).toBe('No connection, trying again…');
  });

  it('keeps only the header with the settings on the sign-in screen', () => {
    const store = createSettings(memoryStorage());
    const view = mount(AppShell, { props: { signedIn: false, store }, slots: { default: '<p data-sign-in>form</p>' }, global });

    expect(view.find('[data-sign-out]').exists()).toBe(false);
    expect(view.find('[data-view]').exists()).toBe(false);
    expect(view.find('[data-settings-button]').exists()).toBe(true);
    expect(view.find('[data-sign-in]').exists()).toBe(true);
  });
});

describe('SettingsPanel', () => {
  it('marks the chosen values and remembers a new theme and palette; the view is not asked about', async () => {
    const storage = memoryStorage();
    const store = createSettings(storage);
    const view = mount(SettingsPanel, { props: { store }, global });

    expect(view.get('[data-setting="theme"][data-value="dark"]').attributes('aria-pressed')).toBe('true');
    await view.get('[data-setting="theme"][data-value="light"]').trigger('click');
    await view.get('[data-setting="palette"][data-value="black"]').trigger('click');
    expect(view.find('[data-setting="view"]').exists(), 'the last one is remembered by itself').toBe(false);

    expect(storage.get(SETTINGS_KEYS.theme)).toBe('light');
    expect(storage.get(SETTINGS_KEYS.palette)).toBe('black');
    expect(document.documentElement.dataset.palette).toBe('black');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(view.get('[data-setting="theme"][data-value="light"]').attributes('aria-pressed')).toBe('true');
  });
});

// spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
describe('who suggests the next message', () => {
  it('is the model of the chat, a model of the list or nobody', async () => {
    const { default: NextMessageSetting } = await import('../src/components/NextMessageSetting.vue');
    const session = fakeSession({ chats: [], features: ['suggest', 'suggest.models'] });
    session.calls.suggestModels.mockResolvedValue(['nvidia:fast/one']);
    const settings = createSettings(memoryStorage());
    const view = mount(NextMessageSetting, { props: { session, settings }, global, attachTo: document.body });
    await flushPromises();
    const choose = async (id: string): Promise<void> => {
      await view.get('[data-next-message-button]').trigger('click');
      await flushPromises();
      document.body.querySelector<HTMLElement>(`[data-next-message-item="${id}"]`)!.click();
      await flushPromises();
    };
    expect(settings.state.nextMessage).toBe('on');
    await choose('nvidia:fast/one');
    expect(settings.state.nextMessage).toBe('nvidia:fast/one');
    await choose('off');
    expect(settings.state.nextMessage).toBe('off');
    await choose('*');
    expect(settings.state.nextMessage).toBe('on');
    view.unmount();
    expect(mount(NextMessageSetting, { props: { session: fakeSession({ chats: [], features: [] }), settings }, global }).find('[data-next-message]').exists()).toBe(false);
  });
});

// spec: brief/client-app.md#выход-из-приложения (main repository)
describe('signing out asks first', () => {
  const $ = (selector: string): HTMLElement | null => document.body.querySelector<HTMLElement>(selector);

  it('leaves only after the person agrees', async () => {
    const view = mount(AppShell, { props: { server: 'https://a.example', state: 'online', store: createSettings(memoryStorage()) }, global, attachTo: document.body });
    await view.get('[data-sign-out]').trigger('click');
    await flushPromises();
    expect(view.emitted('signOut')).toBeUndefined();
    expect($('[role="dialog"]')?.textContent).toContain('a.example');

    $('[data-confirm-cancel]')!.click();
    await flushPromises();
    expect(view.emitted('signOut')).toBeUndefined();
    expect($('[data-confirm-ok]')).toBeNull();

    await view.get('[data-sign-out]').trigger('click');
    await flushPromises();
    $('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(view.emitted('signOut')).toHaveLength(1);
    expect($('[data-confirm-ok]')).toBeNull();
    view.unmount();
  });

  it('drops the question when the app was signed out meanwhile', async () => {
    const view = mount(AppShell, { props: { server: 'https://a.example', state: 'online', store: createSettings(memoryStorage()) }, global, attachTo: document.body });
    await view.get('[data-sign-out]').trigger('click');
    await flushPromises();
    await view.setProps({ signedIn: false });
    await view.setProps({ signedIn: true });
    await flushPromises();
    expect($('[data-confirm-ok]')).toBeNull();
    view.unmount();
  });

  it('forgets the agent it asked about, only after the person agrees', async () => {
    const { default: AgentMenu } = await import('../src/components/AgentMenu.vue');
    const agents = [{ id: '1', title: '', server: 'https://a.example' }, { id: '2', title: 'Work', server: 'https://b.example' }];
    const view = mount(AgentMenu, { props: { agents, current: '2' }, global, attachTo: document.body });
    const ask = async (): Promise<void> => {
      await view.get('[data-agent-menu]').trigger('click');
      await flushPromises();
      [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(i => i.textContent?.includes('Forget this agent'))!.click();
      await flushPromises();
    };
    await ask();
    expect(view.emitted('forget')).toBeUndefined();
    expect($('[role="dialog"]')?.textContent).toContain('Work');
    $('[data-confirm-cancel]')!.click();
    await flushPromises();
    expect(view.emitted('forget')).toBeUndefined();

    await ask();
    $('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(view.emitted('forget')).toEqual([['2']]);

    // another agent came on screen while the question was open: it is not the one to forget
    await ask();
    await view.setProps({ current: '1' });
    await flushPromises();
    expect($('[data-confirm-ok]')).toBeNull();
    view.unmount();
  });
});

describe('what the carrier puts into the shell', () => {
  it('names the agent its own way and adds its settings under the shared ones', async () => {
    const { default: AgentMenu } = await import('../src/components/AgentMenu.vue');
    const store = createSettings(memoryStorage());
    const view = mount(AppShell, {
      props: { server: 'https://a.example', state: 'online', store },
      slots: {
        agent: () => h(AgentMenu, { agents: [{ id: '1', title: '', server: 'https://a.example' }, { id: '2', title: 'Work', server: 'https://b.example' }], current: '2' }),
        settings: () => h('p', { 'data-carrier-setting': '' }, 'tray'),
      },
      global,
    });
    expect(view.find('[data-shell-server]').exists()).toBe(false);
    expect(view.get('[data-agent-menu]').text()).toBe('Work');
    const panel = mount(SettingsPanel, { props: { store }, slots: { default: () => h('p', { 'data-carrier-setting': '' }, 'tray') }, global });
    expect(panel.find('[data-carrier-setting]').exists()).toBe(true);
  });
});
