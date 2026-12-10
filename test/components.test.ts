import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { describe, expect, it } from 'vitest';
import AppShell from '../src/components/AppShell.vue';
import ChatView from '../src/components/ChatView.vue';
import SignIn from '../src/components/SignIn.vue';
import type { Line } from '../src/chat.js';
import { addWords, LANGS, t, useLang } from '../src/i18n.js';

const plugins = { global: { plugins: [ui] } };

describe('ChatView', () => {
  it('shows markup from the agent as text, never as elements', () => {
    const lines: Line[] = [{ id: 'm1', from: 'agent', text: '<img src=x onerror=alert(1)><script>x()</script>', buttons: [], pending: false }];
    const view = mount(ChatView, { props: { lines, typing: false, online: true, submit: () => Promise.resolve(true) }, ...plugins });

    expect(view.find('img').exists()).toBe(false);
    expect(view.find('[data-line-text] script').exists()).toBe(false);
    expect(view.find('[data-line-text]').text()).toBe('<img src=x onerror=alert(1)><script>x()</script>');
  });

  it('hands a pressed button with the id of its message', async () => {
    const lines: Line[] = [{ id: 'm2', from: 'agent', text: 'Allow?', buttons: [[{ text: 'Allow', data: 'ap:1:a' }]], pending: false }];
    const view = mount(ChatView, { props: { lines, typing: false, online: true, submit: () => Promise.resolve(true) }, ...plugins });

    const allow = view.findAll('button').find(b => b.text() === 'Allow');
    await allow?.trigger('click');

    expect(view.emitted('press')).toEqual([['ap:1:a', 'm2']]);
  });

  it('keeps the draft when the message did not leave', async () => {
    const view = mount(ChatView, { props: { lines: [], typing: false, online: true, submit: () => Promise.resolve(false) }, ...plugins });
    const area = view.find('textarea');
    await area.setValue('hello');
    await view.find('form').trigger('submit');
    await new Promise(r => setTimeout(r, 0));

    expect((area.element as HTMLTextAreaElement).value).toBe('hello');
  });
});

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
    addWords({ en: { signInPlaceholder: 'mdc1.… or code' } });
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
  const props = { server: 'https://agent.example', state: 'online' as const, view: 'private' as const };

  it('keeps the name of every section when a narrow window shows only icons', () => {
    const view = mount(AppShell, { props, ...plugins });
    const sections = view.findAll('nav button').slice(0, 3);

    expect(sections).toHaveLength(3);
    for (const b of sections) {
      expect(b.attributes('aria-label')).toBe(b.find('[data-label]').text());
    }
    for (const b of sections) {
      expect(b.find('[data-label]').classes()).toEqual(expect.arrayContaining(['hidden', 'sm:inline']));
    }
  });

  it('gives the side panel its width only on a wide screen', () => {
    const nav = mount(AppShell, { props, ...plugins }).find('nav');

    expect(nav.classes()).toContain('sm:w-56');
    expect(nav.classes()).not.toContain('w-56');
  });

  it('lets the chat scroll inside the window instead of growing the page', () => {
    const main = mount(AppShell, { props, ...plugins }).find('main');

    // a flex child keeps the height of its content without min-h-0: the page grows, the message box leaves the window
    expect(main.classes()).toEqual(expect.arrayContaining(['min-h-0', 'flex-1']));
  });
});
