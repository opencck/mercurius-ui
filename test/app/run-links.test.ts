import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref } from 'vue';
import { runOfLink, useRunLinks } from '../../src/app/run-links.js';
import type { Session } from '../../src/app/session.js';
import { createViewer } from '../../src/app/viewer.js';
import MessageText from '../../src/components/MessageText.js';

const TG = 'https://t.me/some_bot?startapp=run_';
const WEB = 'https://a.example/?run=';

// spec: brief/client-app.md#панель-просмотра (main repository)
describe('a link to a run of this agent', () => {
  it('is known by the beginnings the agent named and nothing else', () => {
    const known = [TG, WEB];
    expect(runOfLink(TG + '12', known)).toEqual({ run: 12, step: null });
    expect(runOfLink(TG + '12_3', known)).toEqual({ run: 12, step: 3 });
    expect(runOfLink(WEB + '12&step=3', known)).toEqual({ run: 12, step: 3 });
    expect(runOfLink('https://t.me/other_bot?startapp=run_12', known), 'a run of another agent').toBeNull();
    for (const bad of [TG, TG + '0', TG + '12x', TG + '12_', WEB + '12&step=3&x=1', TG + '99999999999999999999']) {
      expect(runOfLink(bad, known), bad).toBeNull();
    }
    expect(runOfLink(TG + '12', []), 'an older server').toBeNull();
  });

  it('opens the panel in place, without a question; any other link is asked about', async () => {
    const agent = ref({ runLinks: [] as string[] });
    const viewer = createViewer();
    const openLink = vi.fn();
    const Host = defineComponent({
      setup() {
        useRunLinks({ session: () => ({ agent: computed(() => agent.value) }) as unknown as Session, viewer });
        return () => h(MessageText, { text: `[details](${TG}12_3) [site](https://e.org/)`, openLink });
      },
    });
    const view = mount(Host);
    await view.findAll('a')[0]!.trigger('click');
    expect(openLink, 'the agent has not named its links').toHaveBeenCalledWith(TG + '12_3');
    openLink.mockClear();

    agent.value = { runLinks: [TG] };
    await nextTick();
    const [own, other] = view.findAll('a');
    expect(own!.attributes('title'), 'the address of a messenger is not where it leads').toBeUndefined();
    expect(own!.attributes('data-run-link')).toBeDefined();
    await own!.trigger('click');
    expect(viewer.target.value).toEqual({ kind: 'run', chat: '', run: 12, focus: 3 });
    expect(openLink).not.toHaveBeenCalled();
    viewer.close();
    await own!.trigger('keydown', { key: 'Enter' });
    expect(viewer.target.value).not.toBeNull();
    await other!.trigger('click');
    expect(openLink).toHaveBeenCalledWith('https://e.org/');
  });
});
