import { flushPromises, mount } from '@vue/test-utils';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { chatSettings, deedsOf, mayManage, mayPress } from '../../src/app/chat-deeds.js';
import ChatActions from '../../src/chat/ChatActions.vue';
import { decodeChat } from '../../src/protocol/index.js';
import { chat, fakeSession } from './fake-session.js';

const global = { plugins: [ui] };
const projects = [{ id: 3, name: 'Site', goal: '', status: 'active', access: 'own' }];

afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#личный-чат-становится-общим (main repository)
describe('what a member may do with a chat', () => {
  it('reads the rights the server tells; an older one tells none', () => {
    const raw = { id: 'ws:c1', kind: 'private', project: 3, title: 'A', archived: false, lastMessageAt: null, canWrite: true };
    expect(decodeChat({ ...raw, canManage: false, canShare: true })).toMatchObject({ canManage: false, canShare: true });
    expect(decodeChat(raw)).not.toHaveProperty('canManage');
    expect(mayManage(chat('ws:c1')), 'asked of an older server').toBe(true);
    expect(mayManage(chat('telegram:-1', { kind: 'place' }))).toBe(false);
  });

  // spec: brief/agent-loop.md#место-карточки (main repository)
  it('presses cards where the member reads alone', () => {
    const session = fakeSession({ features: ['press'] });
    expect(mayPress(session, null, true), 'the main private chat').toBe(true);
    expect(mayPress(session, chat('ws:c1'), false)).toBe(true);
    expect(mayPress(session, chat('ws:c1', { kind: 'shared', project: 3 }), false), 'others read it').toBe(false);
    expect(mayPress(session, chat('telegram:-1', { kind: 'place' }), false)).toBe(false);
    expect(mayPress(fakeSession({ features: [] }), chat('ws:c1'), false), 'an older server refuses the press').toBe(false);
  });

  it('offers sharing to who may share, leaving to the members, deleting to who manages', () => {
    const session = fakeSession({ features: ['share'] });
    expect(deedsOf(session, chat('ws:c1', { project: 3, canManage: true, canShare: true }))).toEqual(['share', 'delete']);
    expect(deedsOf(session, chat('ws:c1', { canManage: true, canShare: false })), 'without a project').toEqual(['delete']);
    expect(deedsOf(session, chat('ws:c1', { kind: 'shared', project: 3, canManage: false }))).toEqual(['leave']);
    expect(deedsOf(session, chat('ws:c1', { kind: 'shared', project: 3, canManage: true }))).toEqual(['leave', 'delete']);
    expect(deedsOf(session, chat('ws:c1', { kind: 'shared', project: 3, canManage: false, canWrite: false })), 'who only reads is not in it').toEqual([]);
    expect(deedsOf(session, chat('telegram:-1', { kind: 'place', project: 3, canManage: false }))).toEqual([]);
    expect(deedsOf(fakeSession({ features: [] }), chat('ws:c1', { project: 3, canManage: true, canShare: true })), 'a server without sharing').toEqual(['delete']);
  });

  it('asks before sharing, names who will read it, and shares', async () => {
    const item = chat('ws:c1', { title: 'Draft', project: 3, canManage: true, canShare: true });
    const session = fakeSession({ chats: [item], projects, features: ['share'] });
    const view = mount(ChatActions, { props: { session, chat: item }, global, attachTo: document.body });
    const items = (view.getComponent(UDropdownMenu).props() as Record<string, unknown>).items as { label: string; onSelect: () => void }[][];
    const share = items.flat().find(i => i.label === 'Make it shared');
    share!.onSelect();
    await flushPromises();
    expect(document.body.textContent).toContain('Everyone with access to the project “Site” will read it');
    expect(session.calls.shareChat).not.toHaveBeenCalled();
    document.body.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.shareChat).toHaveBeenCalledWith('ws:c1');
    expect(view.emitted('gone'), 'the chat stays on screen').toBeUndefined();
    view.unmount();
  });

  it('gives a member who does not manage the chat neither rename, archive nor delete', () => {
    const item = chat('ws:c1', { title: 'Team', kind: 'shared', project: 3, canManage: false });
    const view = mount(ChatActions, { props: { session: fakeSession({ chats: [item] }), chat: item }, global });
    const labels = ((view.getComponent(UDropdownMenu).props() as Record<string, unknown>).items as { label: string }[][]).flat().map(i => i.label);
    expect(labels).toEqual(['Pin', 'Members', 'Leave the chat']);
  });

  // spec: brief/channels.md#зеркало-места (main repository)
  it('turns the mirror of the project on and off for who manages a shared chat', () => {
    const item = chat('ws:c1', { title: 'Team', kind: 'shared', project: 3, canManage: true, mirror: false });
    const session = fakeSession({ chats: [item], features: ['mirror'] });
    const view = mount(ChatActions, { props: { session, chat: item }, global });
    const items = (view.getComponent(UDropdownMenu).props() as Record<string, unknown>).items as { label: string; checked?: boolean; onUpdateChecked?: (on: boolean) => void }[][];
    const mirror = items.flat().find(i => i.label === 'Mirror of the project');
    expect(mirror?.checked).toBe(false);
    mirror!.onUpdateChecked!(true);
    expect(session.calls.setMirror).toHaveBeenCalledWith('ws:c1', true);
    const older = mount(ChatActions, { props: { session: fakeSession({ chats: [item], features: [] }), chat: item }, global });
    expect(((older.getComponent(UDropdownMenu).props() as Record<string, unknown>).items as { label: string }[][]).flat().map(i => i.label), 'a server without the mirror').not.toContain('Mirror of the project');
  });
});

// spec: brief/client-app.md#вид-консоль (main repository) — меню вкладки как меню чата
describe('what a member sets on a chat in every menu of it', () => {
  it('offers the members, answering when mentioned and the mirror of a shared chat to who manages it', () => {
    const session = fakeSession({ features: ['marks', 'mirror'] });
    const item = chat('ws:c1', { kind: 'shared', project: 3, canManage: true, mentionOnly: false, mirror: true });
    let members = 0;
    const items = chatSettings(session, item, k => k, () => { members++; });
    expect(items.map(i => [i.label, i.checked])).toEqual([['action.pin', undefined], ['action.members', undefined], ['action.mentionOnly', false], ['action.mirror', true]]);
    items[1]!.run();
    items[3]!.run();
    expect(members).toBe(1);
    expect(session.calls.setMirror).toHaveBeenCalledWith('ws:c1', false);
    expect(chatSettings(session, chat('ws:c1', { kind: 'shared', project: 3, canManage: false }), k => k, () => undefined).map(i => i.label), 'who does not manage it').toEqual(['action.pin', 'action.members']);
  });

  it('switches the mode of a group of a messenger for who may, naming that it is of the whole group', () => {
    const session = fakeSession({ features: [] });
    const place = { id: 'telegram:-1#7', kind: 'place', project: 3, title: 'Team #7', archived: false, canWrite: true, messenger: 'telegram', mentionOnly: true };
    const item = decodeChat({ ...place, canMode: true })!;
    const items = chatSettings(session, item, k => k, () => undefined);
    expect(items.map(i => [i.label, i.checked])).toEqual([['action.mentionOnlyGroup', true]]);
    items[0]!.run();
    expect(session.calls.setMentionOnly).toHaveBeenCalledWith('telegram:-1#7', false);
    expect(chatSettings(session, decodeChat({ ...place, canMode: false })!, k => k, () => undefined)).toEqual([]);
    expect(chatSettings(session, decodeChat(place)!, k => k, () => undefined), 'an older server').toEqual([]);
  });
});
