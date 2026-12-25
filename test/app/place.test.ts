import { flushPromises, mount } from '@vue/test-utils';
import ProjectMenu from '../../src/console/ProjectMenu.vue';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDrafts, createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { createImages } from '../../src/app/images.js';
import { createPlace, PLACE_KEY } from '../../src/app/place.js';
import ChatScreen from '../../src/chat/ChatScreen.vue';
import ChatSidebar from '../../src/chat/ChatSidebar.vue';
import ConsoleScreen from '../../src/console/ConsoleScreen.vue';
import { preset } from '../../src/console/layout.js';
import { memoryStorage } from '../../src/settings/index.js';
import { projectsLoaded } from '../../src/state/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const images = createImages(() => Promise.resolve('/x'), () => Promise.resolve(null));
const projects = [{ id: 8, name: 'News', goal: '', status: 'active', access: 'owner' }, { id: 5, name: 'Talk', goal: '', status: 'active', access: 'owner' }];
const chats = [chat('ws:c1', { title: 'Notes' }), chat('ws:c2', { title: 'Console 2', project: 8 }), chat('ws:c3', { title: 'Console 3', project: 8 })];

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — одно место на оба вида
describe('the place shown, kept for both views', () => {
  it('keeps the chat or the project page and the project on the device', () => {
    const storage = memoryStorage();
    const place = createPlace(storage);
    expect(place.get()).toEqual({ shown: null, project: null });
    place.set({ shown: { kind: 'chat', id: 'ws:c2' }, project: 8 });
    expect(createPlace(storage).get()).toEqual({ shown: { kind: 'chat', id: 'ws:c2' }, project: 8 });
    place.set({ shown: { kind: 'project', id: 5 }, project: 5 });
    expect(createPlace(storage).get()).toEqual({ shown: { kind: 'project', id: 5 }, project: 5 });

    storage.set(PLACE_KEY, '{"shown":{"kind":"chat","id":7},"project":"x"}');
    expect(createPlace(storage).get(), 'what is not a place is none').toEqual({ shown: null, project: null });
    storage.set(PLACE_KEY, 'not json');
    expect(createPlace(storage).get()).toEqual({ shown: null, project: null });

    place.set({ shown: { kind: 'chat', id: 'ws:c2' }, project: 8 });
    clearDrafts(storage);
    expect(createPlace(storage).get(), 'signing out forgets it').toEqual({ shown: null, project: null });
  });

  it('tells the window the project the console view opens on, also without a console in it', () => {
    const place = createPlace(memoryStorage());
    place.set({ shown: { kind: 'chat', id: 'ws:c9' }, project: 5 });
    const set = vi.spyOn(place, 'set');
    mount(ConsoleScreen, { props: { session: fakeSession({ chats, projects }), images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), history: createInputHistory(memoryStorage()), place }, global });
    expect(set).toHaveBeenCalledWith({ shown: { kind: 'chat', id: 'ws:c9' }, project: 5 });
  });

  it('opens the chat view on the chat kept and tells the chat and its project picked there', async () => {
    const storage = memoryStorage();
    const place = createPlace(storage);
    place.set({ shown: { kind: 'chat', id: 'ws:c2' }, project: 8 });
    const session = fakeSession({ chats, projects });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(storage), place }, global });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:c2');

    view.getComponent(ChatSidebar).vm.$emit('open', 'ws:c1');
    await flushPromises();
    expect(place.get()).toEqual({ shown: { kind: 'chat', id: 'ws:c1' }, project: null });
    view.getComponent(ChatSidebar).vm.$emit('open', 'ws:c3');
    await flushPromises();
    expect(place.get()).toEqual({ shown: { kind: 'chat', id: 'ws:c3' }, project: 8 });
    view.getComponent(ChatSidebar).vm.$emit('project', 5);
    await flushPromises();
    expect(place.get()).toEqual({ shown: { kind: 'project', id: 5 }, project: 5 });
    view.unmount();
  });

  // spec: brief/client-app.md#создание-и-удаление-проекта-в-приложении (main repository)
  it('leaves a project deleted elsewhere in both views, and not one the list has not told yet', async () => {
    const without = (id: number) => projects.filter(p => p.id !== id);
    const place = createPlace(memoryStorage());
    place.set({ shown: { kind: 'project', id: 5 }, project: 5 });
    const session = fakeSession({ chats, projects });
    const view = mount(ChatScreen, { props: { session, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), place }, global });
    expect(session.calls.showProject).toHaveBeenLastCalledWith(5);
    session.set(s => projectsLoaded(s, 'main', without(5)));
    await flushPromises();
    expect(place.get()).toEqual({ shown: null, project: null });
    view.unmount();

    const other = createPlace(memoryStorage());
    other.set({ shown: null, project: 8 });
    const late = fakeSession({ chats });
    const wall = mount(ConsoleScreen, { props: { session: late, images, openLink: () => undefined, download: null, drafts: createDrafts(memoryStorage()), history: createInputHistory(memoryStorage()), place: other }, global });
    await flushPromises();
    expect(wall.getComponent(ProjectMenu).props('project'), 'the list is not read yet').toBe(8);
    late.set(s => projectsLoaded(s, 'main', projects));
    await flushPromises();
    late.set(s => projectsLoaded(s, 'main', without(8)));
    await flushPromises();
    expect(wall.getComponent(ProjectMenu).props('project')).toBe(null);
    wall.unmount();
  });

  it('gives way to the private chat when the chat kept is gone', async () => {
    const storage = memoryStorage();
    const place = createPlace(storage);
    place.set({ shown: { kind: 'chat', id: 'ws:c404' }, project: 8 });
    const view = mount(ChatScreen, { props: { session: fakeSession({ chats, projects }), images, openLink: () => undefined, download: null, drafts: createDrafts(storage), place }, global });
    await flushPromises();
    expect(view.get('[data-chat-pane]').attributes('data-chat-pane')).toBe('ws:p5');
    view.unmount();
  });

  it('opens the console view on the project kept, with the chat kept on screen, and tells the project chosen there', async () => {
    const storage = memoryStorage();
    const place = createPlace(storage);
    place.set({ shown: { kind: 'chat', id: 'ws:c3' }, project: 8 });
    const session = fakeSession({ chats, projects, pages: {} });
    session.calls.layout.mockResolvedValue({ layout: preset('columns', ['ws:c2', 'ws:c3']) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    const view = mount(ConsoleScreen, {
      props: { session, images, openLink: () => undefined, drafts: createDrafts(storage), history: createInputHistory(storage), place }, global, attachTo: document.body,
    });
    await flushPromises();
    expect(session.calls.layout).toHaveBeenCalledWith(8, 'main');
    expect(view.get('[role="tab"][aria-selected="true"]').attributes('data-console-tab-chat'), 'the chat of the chat view is the console on screen').toBe('ws:c3');

    await view.get('[data-console-tab-chat="ws:c2"]').trigger('click');
    expect(place.get()).toEqual({ shown: { kind: 'chat', id: 'ws:c2' }, project: 8 });

    session.calls.layout.mockResolvedValue({ layout: preset('one', []) as unknown as Record<string, unknown>, version: 1, dropped: [] });
    view.getComponent(ProjectMenu).vm.$emit('pick', 5);
    await flushPromises();
    expect(session.calls.layout).toHaveBeenLastCalledWith(5, 'main');
    expect(place.get(), 'a project without consoles shows its page in the chat view').toEqual({ shown: { kind: 'project', id: 5 }, project: 5 });
    view.getComponent(ProjectMenu).vm.$emit('pick', null);
    await flushPromises();
    expect(place.get().project).toBeNull();
    view.unmount();
  });
});
