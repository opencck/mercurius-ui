import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ActionButton from '../src/components/ActionButton.vue';
import { menuFor } from '../src/app/context-menu.js';

const global = { plugins: [ui] };
const env = { edit: null, openLink: null, copyText: () => undefined };
const action = (id: string, run = vi.fn()) => ({ id, icon: 'i-lucide-mic', label: id, mark: 'data-' + id, run });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the action button of an input', () => {
  it('does the chosen action on a click and carries its mark', async () => {
    const voice = action('voice');
    const talk = action('talk');
    const w = mount(ActionButton, { props: { actions: [voice, talk], choice: 'talk' }, global });
    expect(w.get('[data-action-button]').attributes('data-action')).toBe('talk');
    await w.get('[data-talk]').trigger('click');
    expect(talk.run).toHaveBeenCalledOnce();
    expect(voice.run).not.toHaveBeenCalled();
  });

  it('falls to the first action when the chosen one is not offered now', () => {
    const w = mount(ActionButton, { props: { actions: [action('voice'), action('file')], choice: 'talk' }, global });
    expect(w.get('[data-action-button]').attributes('data-action')).toBe('voice');
  });

  it('is not there without an action', () => {
    expect(mount(ActionButton, { props: { actions: [], choice: 'talk' }, global }).find('[data-action-button]').exists()).toBe(false);
  });

  it('offers its actions in the menu of the right button, the chosen one marked', () => {
    const w = mount(ActionButton, { props: { actions: [action('voice'), action('talk')], choice: 'talk' }, global, attachTo: document.body });
    const sections = menuFor(w.get('button').element, null, env);
    expect(sections).toHaveLength(1);
    expect(sections[0]!.map(i => [i.label, i.checked])).toEqual([['voice', false], ['talk', true]]);
    sections[0]![0]!.run();
    expect(w.emitted('choose')).toEqual([['voice']]);
  });

  it('has no menu with one action', () => {
    const w = mount(ActionButton, { props: { actions: [action('voice')], choice: 'voice' }, global, attachTo: document.body });
    expect(menuFor(w.get('button').element, null, env)).toEqual([]);
  });
});
