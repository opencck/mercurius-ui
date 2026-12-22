import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import MachinesList from '../../src/machines/MachinesList.vue';
import { paneKindOf } from '../../src/panes/panes.js';
import { decodeMachines, decodeNotice, type MachineRow } from '../../src/protocol/index.js';
import { noticeReceived } from '../../src/state/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

const row = (over: Partial<MachineRow> = {}): MachineRow => ({
  id: 3, name: 'desk', os: 'windows', status: 'active', online: true, holder: '', folder: 'C:\\work', shares: ['screen', 'skills'],
  skills: 2, skillsWaiting: 1, lastSeen: 1766300000, can: [], blocked: false, live: [], asks: false, watchers: [], ...over,
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the machines of the app', () => {
  it('reads only what is of its shape', () => {
    const got = decodeMachines({ context: 'project:3', items: [{ ...row(), shares: ['screen', 'keyboard'] }, { id: 4, status: 'gone' }, { id: 'x' }] })!;
    expect(got.items).toHaveLength(1);
    expect(got.items[0]!.shares).toEqual(['screen']);
    expect(decodeMachines({ context: '../x', items: [] })).toBeNull();
    expect(paneKindOf('machines:member:5')).toBe('machines');
  });

  // spec: brief/connections.md#список-машин-и-отзыв (main repository)
  it('groups the machines by state and asks before what cannot be taken back', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.machines.mockResolvedValue({ context: 'member:5', items: [row({ can: ['revoke'] }), row({ id: 8, name: 'old', status: 'revoked', online: false, can: ['delete'] }), row({ id: 9, name: 'far', online: false, blocked: true, can: ['rebind'] })] });
    const w = mount(MachinesList, { props: { session, context: 'member:5' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.findAll('[data-machines-group]').map(g => g.attributes('data-machines-group'))).toEqual(['online', 'offline', 'revoked']);
    expect(w.find('[data-machine="9"] [data-machine-blocked]').exists()).toBe(true);
    await w.get('[data-machine="8"] [data-machine-do="delete"]').trigger('click');
    expect(session.calls.machineAct).not.toHaveBeenCalled();
    expect(w.get('[data-machine-ask]').text()).toContain('old');
    await w.get('[data-machine-yes]').trigger('click');
    await flushPromises();
    expect(session.calls.machineAct).toHaveBeenCalledWith('member:5', 8, 'delete');
    await w.get('[data-machine="9"] [data-machine-do="rebind"]').trigger('click');
    await flushPromises();
    expect(session.calls.machineAct).toHaveBeenLastCalledWith('member:5', 9, 'rebind');
    w.unmount();
  });

  it('shows the machines with their state, folder and skills, and reads them again on its event', async () => {
    expect(decodeNotice('machines.changed', { context: 'member:5' })).toEqual({ type: 'panel.changed', kind: 'machines', context: 'member:5' });
    const session = fakeSession({ chats: [] });
    session.calls.machines.mockResolvedValue({ context: 'project:3', items: [row(), row({ id: 7, name: 'build', online: false, holder: 'Roman (#5)', folder: '', shares: [], skills: 0, skillsWaiting: 0 })] });
    const w = mount(MachinesList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-machine="3"] [data-machine-state]').attributes('data-machine-state')).toBe('online');
    expect(w.get('[data-machine="3"] [data-machine-folder]').text()).toContain('C:\\work');
    expect(w.get('[data-machine="3"] [data-machine-shares]').text()).toContain('2');
    expect(w.get('[data-machine="7"] [data-machine-state]').attributes('data-machine-state')).toBe('offline');
    expect(w.find('[data-machine="7"] [data-machine-folder]').exists()).toBe(false);
    expect(w.get('[data-machine="7"]').text()).toContain('Roman (#5)');

    const before = session.calls.machines.mock.calls.length;
    const id = session.state.value.current!;
    session.state.value = noticeReceived(session.state.value, id, { type: 'panel.changed', kind: 'machines', context: 'project:3' });
    await flushPromises();
    expect(session.calls.machines.mock.calls.length).toBe(before + 1);
    w.unmount();
  });
});
