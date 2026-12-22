import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { describe, expect, it } from 'vitest';
import AppShell from '../src/components/AppShell.vue';
import SignIn from '../src/components/SignIn.vue';
import { addWords, LANGS, t, useLang } from '../src/i18n.js';

const plugins = { global: { plugins: [ui] } };

describe('SignIn', () => {
  it('shows the error the application answers with', async () => {
    const view = mount(SignIn, { props: { signIn: () => Promise.resolve('insecure') }, ...plugins });
    await view.find('form').trigger('submit');
    await new Promise(r => setTimeout(r, 0));

    expect(view.find('[role="alert"]').exists()).toBe(true);
  });

  it('takes the placeholder of the code from the words, so a carrier can change it', () => {
    addWords({ en: { signInPlaceholder: 'carrier placeholder' } });
    const view = mount(SignIn, { props: { signIn: () => Promise.resolve(null) }, ...plugins });

    expect(view.find('input[type="password"]').attributes('placeholder')).toBe('carrier placeholder');
    addWords({ en: { signInPlaceholder: 'mdc1.…' } });
  });

  it('offers no sign-in by mk_ keys in any language', () => {
    for (const lang of LANGS) {
      useLang(lang);
      for (const key of ['signInHint', 'signInPlaceholder', 'key', 'error.key', 'error.unsafe']) {
        expect(t(key), lang + ' ' + key).not.toMatch(/mk_|apikey/);
        expect(t(key), lang + ' ' + key).not.toBe(key);
      }
    }
    useLang('en');
  });
});

describe('AppShell', () => {
  const props = { server: 'https://agent.example', state: 'online' as const };

  it('names its sign-out button, which shows only an icon', () => {
    const view = mount(AppShell, { props, ...plugins });

    expect(view.get('[data-sign-out]').attributes('aria-label')).toBe('Sign out');
    expect(view.get('[data-shell-server]').text()).toBe('https://agent.example');
  });

  it('puts the buttons of the device of the carrier beside the dictation, before the switch of the views', () => {
    const view = mount(AppShell, { props, slots: { device: '<button data-device-button>PC</button>' }, ...plugins });
    const header = view.get('[data-shell-header]').element;
    const buttons = [...header.querySelectorAll('[data-device-button], [data-sign-out]')];
    expect(buttons[0]?.hasAttribute('data-device-button')).toBe(true);
    expect(header.querySelector('[data-shell-server]')?.compareDocumentPosition(buttons[0]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('lets the chat scroll inside the window instead of growing the page', () => {
    const main = mount(AppShell, { props, ...plugins }).find('main');

    // a flex child keeps the height of its content without min-h-0: the page grows, the message box leaves the window
    expect(main.classes()).toEqual(expect.arrayContaining(['min-h-0', 'flex-1']));
  });
});
