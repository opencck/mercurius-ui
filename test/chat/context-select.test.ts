import { flushPromises, mount } from '@vue/test-utils';
import UPopover from '@nuxt/ui/components/Popover.vue';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import ContextList from '../../src/chat/ContextList.vue';
import ContextSelect from '../../src/chat/ContextSelect.vue';
import { decodeChatContext, decodeChatContexts, decodeChatInfo } from '../../src/protocol/index.js';
import type { ChatContextItem, ChatInfo } from '../../src/protocol/index.js';
import { chat, fakeSession } from './fake-session.js';

const global = { plugins: [ui] };
const personal = { id: 'personal', kind: 'personal' as const, project: null, title: 'personal context' };
const news = { id: 'project:8', kind: 'project' as const, project: 8, title: 'News' };
const talk = { id: 'project:5', kind: 'project' as const, project: 5, title: 'LessTalk' };
const info = (conversationContext: ChatContextItem | null): ChatInfo => ({ project: null, model: null, effort: null, usage: null, context: null, choice: null, conversationContext });

afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository)
describe('the context of a conversation in the protocol', () => {
  it('reads the context of chat.info, the list and the answer of a switch', () => {
    const base = { project: null, model: null, effort: null, usage: null, context: null };
    expect(decodeChatInfo({ ...base, conversationContext: news })?.conversationContext).toEqual(news);
    expect(decodeChatInfo({ ...base, conversationContext: null })?.conversationContext).toBeNull();
    expect(decodeChatInfo(base)?.conversationContext, 'an older server tells none').toBeUndefined();
    expect(decodeChatInfo({ ...base, conversationContext: { id: 'x', kind: 'odd', project: null, title: 't' } })?.conversationContext).toBeNull();

    expect(decodeChatContexts({ items: [personal, news, { id: 7 }, { id: 'project:x', kind: 'project', project: 'x', title: 'bad' }], current: 'project:8' }))
      .toEqual({ items: [personal, news], current: 'project:8' });
    expect(decodeChatContexts({ items: 'no', current: 'personal' })).toBeNull();
    expect(decodeChatContext({ context: 'global' })).toEqual({ context: 'global' });
    expect(decodeChatContext({ context: 7 })).toBeNull();
  });
});

describe('the choice of the context of a chat', () => {
  it('is a mark alone while the context is the expected one, and names another one', async () => {
    const session = fakeSession({ chats: [chat('ws:c2', { project: 8 })], features: ['info', 'context'] });
    const view = mount(ContextSelect, { props: { session, chat: 'ws:c2', info: info(news), expected: 'project:8' }, global });
    expect(view.get('[data-context-select]').text()).toBe('');
    expect(view.get('[data-context-select]').attributes('title')).toContain('News');
    await view.setProps({ info: info(talk) });
    expect(view.get('[data-context-select]').text()).toBe('LessTalk');
    await view.setProps({ info: info(personal), expected: 'personal' });
    expect(view.get('[data-context-select]').text()).toBe('');
  });

  it('is not shown when the server tells no context or serves no choice', () => {
    const none = mount(ContextSelect, { props: { session: fakeSession({ features: ['info', 'context'] }), chat: 'ws:c2', info: info(null), expected: 'personal' }, global });
    expect(none.find('[data-context-select]').exists()).toBe(false);
    const old = mount(ContextSelect, { props: { session: fakeSession({ features: ['info'] }), chat: 'ws:c2', info: info(news), expected: 'personal' }, global });
    expect(old.find('[data-context-select]').exists()).toBe(false);
  });

  it('asks the list on opening, switches and tells the change', async () => {
    const session = fakeSession({ chats: [chat('ws:c2', { project: 8 })], features: ['info', 'context'] });
    session.calls.chatContexts.mockResolvedValue({ items: [personal, news, talk], current: 'project:8' });
    const view = mount(ContextSelect, { props: { session, chat: 'ws:c2', info: info(news), expected: 'project:8' }, global });
    expect(session.calls.chatContexts).not.toHaveBeenCalled();
    view.getComponent(UPopover).vm.$emit('update:open', true);
    await flushPromises();
    expect(session.calls.chatContexts).toHaveBeenCalledWith('ws:c2');
    const list = view.getComponent(ContextList);
    expect(list.props()).toMatchObject({ items: [personal, news, talk], current: 'project:8' });

    list.vm.$emit('pick', 'project:5');
    await flushPromises();
    expect(session.calls.setChatContext).toHaveBeenCalledWith('ws:c2', 'project:5');
    expect(view.emitted('changed')).toHaveLength(1);
    list.vm.$emit('pick', 'project:5');
    await flushPromises();
    expect(session.calls.setChatContext, 'the context it already has is not set again').toHaveBeenCalledTimes(1);
  });
});

describe('the list of contexts', () => {
  it('shows them one per line, marks the current one, narrows by the parts typed and picks', async () => {
    const view = mount(ContextList, { props: { items: [personal, news, talk], current: 'project:8' }, global });
    expect(view.findAll('[data-context-item]').map(i => [i.attributes('data-context-item'), i.attributes('aria-checked')])).toEqual([
      ['personal', 'false'], ['project:8', 'true'], ['project:5', 'false'],
    ]);
    const search = view.get('[data-context-search]');
    await search.setValue('less ta');
    expect(view.findAll('[data-context-item]').map(i => i.text())).toEqual(['LessTalk']);
    await search.trigger('keydown', { key: 'Enter' });
    expect(view.emitted('pick')).toEqual([['project:5']]);
    await search.setValue('zzz');
    expect(view.get('[data-context-none]').text()).toBe('Nothing found');
    await search.setValue('');
    await view.findAll('[data-context-item]')[0]!.trigger('click');
    expect(view.emitted('pick')![1]).toEqual(['personal']);
  });
});
