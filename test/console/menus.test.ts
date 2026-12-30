import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import PickList from '../../src/components/PickList.vue';
import ChatMenu from '../../src/console/ChatMenu.vue';
import ProjectMenu from '../../src/console/ProjectMenu.vue';
import { preset, withoutChats } from '../../src/console/layout.js';
import { eventReceived, projectNews } from '../../src/state/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const body = { global, attachTo: document.body };
const projects = [
  { id: 3, name: 'Новости города', goal: '', status: 'active', access: 'own' },
  { id: 4, name: 'Архив', goal: '', status: 'active', access: 'read' },
];
const $ = <T extends HTMLElement>(q: string): T | null => document.body.querySelector<T>(q);
const ids = (name: string): (string | null)[] => [...document.body.querySelectorAll(`[data-${name}-item]`)].map(e => e.getAttribute(`data-${name}-item`));
async function type(q: string, text: string): Promise<void> {
  const input = $<HTMLInputElement>(q)!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await flushPromises();
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a chat that waits for a decision', () => {
  it('has its own sign in the menu of chats', async () => {
    const session = fakeSession({ chats: [chat('ws:c1', { project: 3 }), chat('ws:c2', { project: 3 })] });
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'waiting' }));
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c2', seq: 1, type: 'status', status: 'working' }));
    const view = mount(ChatMenu, { ...body, props: { session, project: 3, opened: new Set<string>() } });
    await view.get('[data-console-chats]').trigger('click');
    await flushPromises();
    expect(document.querySelectorAll('[data-pick-asks]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-pick-working]')).toHaveLength(1);
    view.unmount();
  });
});

// spec: brief/client-app.md#вид-консоль (main repository) — меню проектов и меню чатов
describe('a list with a search', () => {
  it('finds by parts over the name and the detail, hides empty sections and picks with the keys', async () => {
    const view = mount(PickList, { ...body, props: { name: 'x', placeholder: 'Find', current: 'b', sections: [
      { title: 'One', items: [{ id: 'a', label: 'Team chat', detail: 'Telegram' }, { id: 'b', label: 'Team notes' }] },
      { title: 'Two', items: [{ id: 'c', label: 'Other' }] },
    ] } });
    expect(view.findAll('[data-x-section]').map(s => s.text())).toEqual(['One', 'Two']);
    expect(view.get('[data-x-item="b"]').attributes('aria-checked')).toBe('true');
    const search = view.get('[data-x-search]');
    await search.trigger('keydown', { key: 'ArrowUp' });
    await search.trigger('keydown', { key: 'Enter' });
    await search.trigger('keydown', { key: 'ArrowDown' });
    await search.trigger('keydown', { key: 'Enter' });
    expect(view.emitted('pick'), 'the arrows go round over the sections').toEqual([['c'], ['a']]);
    await search.setValue('tele tea');
    expect(view.findAll('[data-x-section]').map(s => s.text())).toEqual(['One']);
    expect(ids('x')).toEqual(['a']);
    await search.setValue('zzz');
    expect(view.find('[data-x-none]').exists()).toBe(true);
    view.unmount();
  });
});

describe('the menu of projects', () => {
  it('finds a project by parts of its name, tells its unread and picks it', async () => {
    const session = fakeSession({ projects, chats: [chat('ws:c1', { project: 3, unread: 2 }), chat('ws:c2', { project: 3, unread: 3 }), chat('ws:c3', { project: 3, unread: 9, archived: true })] });
    const view = mount(ProjectMenu, { ...body, props: { session, project: null } });
    expect(view.get('[data-console-project]').text()).toBe('Without a project');
    await view.get('[data-console-project]').trigger('click');
    await flushPromises();
    expect(ids('project'), 'without a project first, then by name').toEqual(['none', '4', '3']);
    expect($('[data-project-item="3"] [data-pick-unread]')?.textContent).toBe('5');
    expect($('[data-project-item="4"] [data-pick-unread]')).toBeNull();
    await type('[data-project-search]', 'гор нов');
    expect(ids('project')).toEqual(['3']);
    $('[data-project-item="3"]')!.click();
    await flushPromises();
    expect(view.emitted('pick')).toEqual([[3]]);
    await view.setProps({ project: 3 });
    expect(view.get('[data-console-project]').text()).toBe('Новости города');
    view.unmount();
  });
});

// spec: brief/client-app.md#отметки-проектов (main repository)
describe('what goes on in the projects', () => {
  it('is told on each row, and of the others on the closed menu', async () => {
    const session = fakeSession({ projects, chats: [chat('ws:c1', { project: 3 }), chat('ws:c2', { project: 4 })] });
    const view = mount(ProjectMenu, { ...body, props: { session, project: 3 } });
    expect(view.find('[data-projects-elsewhere]').exists()).toBe(false);
    session.set(s => eventReceived(s, 'main', { chat: 'ws:c1', seq: 1, type: 'status', status: 'working' }));
    await flushPromises();
    expect(view.find('[data-projects-elsewhere]').exists(), 'the work of the project shown is on the screen itself').toBe(false);
    await view.setProps({ project: null });
    expect(view.find('[data-elsewhere-working]').exists()).toBe(true);
    session.set(s => projectNews(s, 'main', 4));
    await flushPromises();
    expect(view.get('[data-projects-elsewhere]').attributes('title')).toBe('Other projects: Working, something new');
    await view.get('[data-console-project]').trigger('click');
    await flushPromises();
    expect($('[data-project-item="3"] [data-pick-working]')).not.toBeNull();
    expect($('[data-project-item="3"] [data-pick-dot]')).toBeNull();
    expect($('[data-project-item="4"] [data-pick-dot]')).not.toBeNull();
    view.unmount();
  });
});

// spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository)
describe('creating and deleting a project', () => {
  const features = ['project', 'projects.edit'];

  it('creates one from the menu, keeps the dialog on a refusal, and opens it', async () => {
    const session = fakeSession({ projects, features });
    session.calls.createProject.mockResolvedValueOnce({ ok: false, text: 'the name is taken' });
    const view = mount(ProjectMenu, { ...body, props: { session, project: null } });
    await view.get('[data-console-project]').trigger('click');
    await flushPromises();
    expect($('[data-project-delete]'), 'nothing to delete without a project').toBeNull();
    $('[data-project-new]')!.click();
    await flushPromises();
    await type('[data-prompt-input]', 'Сад');
    $('[data-prompt-ok]')!.click();
    await flushPromises();
    expect($('[data-prompt-error]')?.textContent).toBe('the name is taken');
    expect(view.emitted('pick')).toBeUndefined();
    $('[data-prompt-ok]')!.click();
    await flushPromises();
    expect(session.calls.createProject.mock.calls).toEqual([['Сад'], ['Сад']]);
    expect(view.emitted('pick')).toEqual([[9]]);
    view.unmount();
  });

  it('asks before deleting, tells why it was not done, and leaves the project after', async () => {
    const session = fakeSession({ projects, features });
    session.calls.deleteProject.mockResolvedValueOnce({ ok: false, text: 'the agent works there' });
    const view = mount(ProjectMenu, { ...body, props: { session, project: 3 } });
    await view.get('[data-console-project]').trigger('click');
    await flushPromises();
    $('[data-project-delete]')!.click();
    await flushPromises();
    expect(session.calls.deleteProject).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('«Новости города»');
    $('[data-confirm-ok]')!.click();
    await flushPromises();
    expect($('[data-confirm-error]')?.textContent).toBe('the agent works there');
    expect(view.emitted('pick')).toBeUndefined();
    $('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.deleteProject).toHaveBeenLastCalledWith(3, 'Новости города');
    expect(view.emitted('pick')).toEqual([[null]]);
    view.unmount();
  });

  it('offers neither where the server has no such calls', async () => {
    const view = mount(ProjectMenu, { ...body, props: { session: fakeSession({ projects }), project: 3 } });
    await view.get('[data-console-project]').trigger('click');
    await flushPromises();
    expect($('[data-project-new]')).toBeNull();
    expect($('[data-project-delete]')).toBeNull();
    view.unmount();
  });
});

describe('the menu of the chats of a project', () => {
  const chats = [
    chat('ws:c1', { title: 'Console 1', project: 3 }),
    chat('ws:c2', { title: 'Pinned', project: 3, pinned: true, lastMessageAt: '2026-12-16T10:00:00Z' }),
    chat('ws:c3', { title: 'Team', kind: 'shared', project: 3, unread: 4 }),
    chat('telegram:-1', { title: 'Topic', kind: 'place', messenger: 'telegram', project: 3 }),
    chat('slack:C1', { title: 'dev', kind: 'place', messenger: 'slack', project: 3, unread: 1 }),
    chat('ws:c4', { title: 'Old', project: 3, archived: true }),
    chat('ws:c5', { title: 'Elsewhere', project: 4 }),
  ];

  it('puts shared chats and places of messengers together, the own consoles apart, and tells which are open', async () => {
    const session = fakeSession({ projects, chats });
    const view = mount(ChatMenu, { ...body, props: { session, project: 3, opened: new Set(['ws:c1', 'slack:C1']) } });
    expect(view.get('[data-console-chats-unread]').text()).toBe('5');
    await view.get('[data-console-chats]').trigger('click');
    await flushPromises();
    expect([...document.body.querySelectorAll('[data-chats-section]')].map(s => s.textContent)).toEqual(['Personal', 'Shared', 'Consoles']);
    expect(ids('chats'), 'a pinned chat is here too, an archived one and one of another project are not').toEqual(['ws:p5', 'slack:C1', 'ws:c3', 'telegram:-1', 'ws:c2', 'ws:c1']);
    expect(ids('chats').filter(id => $(`[data-chats-item="${id}"] [data-pick-dot]`) !== null)).toEqual(['slack:C1', 'ws:c1']);
    await type('[data-chats-search]', 'telegram');
    expect(ids('chats'), 'found by the messenger').toEqual(['telegram:-1']);
    $('[data-chats-item="telegram:-1"]')!.click();
    await flushPromises();
    expect(view.emitted('pick')).toEqual([['telegram:-1']]);
    view.unmount();
  });

  it('has the private chat with the agent first when there is no project', async () => {
    const view = mount(ChatMenu, { ...body, props: { session: fakeSession({ chats: [chat('ws:c9', { title: 'Notes' })] }), project: null, opened: new Set<string>() } });
    await view.get('[data-console-chats]').trigger('click');
    await flushPromises();
    expect(ids('chats')).toEqual(['ws:p5', 'ws:c9']);
    view.unmount();
  });
});

describe('a layout without some chats', () => {
  it('drops their panes and keeps the rest in shape', () => {
    const three = preset('grid', ['ws:c1', 'ws:c2', 'ws:c3']);
    const left = withoutChats(three, c => c === 'ws:c2');
    expect(left.panes.map(p => p.chat)).toEqual(['ws:c1', 'ws:c3']);
    expect(left.tree.root.type === 'branch' ? left.tree.root.children.length : 0).toBe(2);
    expect(withoutChats(three, () => true)).toMatchObject({ panes: [], tree: { root: { type: 'branch', children: [] } } });
  });
});
