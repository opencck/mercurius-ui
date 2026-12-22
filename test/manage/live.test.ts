import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ManageScreen from '../../src/manage/ManageScreen.vue';
import { bytesOf, createLive, samplesOf, type LiveState } from '../../src/machines/live.js';
import MachinesList from '../../src/machines/MachinesList.vue';
import { decodeDisplays, decodeWatchNext, decodeWatchOpen, type MachineRow, type WatchNext, type WatchOpen } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

const ID = 'a'.repeat(32);
afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/connections.md#живой-экран-и-звук (main repository)
describe('a live view of a machine', () => {
  const setup = (opens: (WatchOpen | { error: string })[], nexts: (WatchNext | { error: string })[]) => {
    const states: LiveState[] = [];
    const pictures: string[] = [];
    const calls = {
      open: vi.fn(() => Promise.resolve(opens.shift() ?? { error: 'no more' })),
      next: vi.fn((_watch: string, _after: number) => (nexts.length > 0 ? Promise.resolve(nexts.shift()!) : new Promise<WatchNext>(() => undefined))),
      close: vi.fn(() => Promise.resolve({ ok: true })),
    };
    const live = createLive('screen', calls, { picture: (j, w, h) => pictures.push(`${String.fromCharCode(...j)} ${w}x${h}`) }, s => states.push(s), () => Promise.resolve());
    return { states, pictures, calls, live };
  };

  it('waits for the word of the holder, then takes one picture after another until the end', async () => {
    const x = setup([{ state: 'asked' }, { state: 'asked' }, { state: 'live', watch: ID }], [{ seq: 4, jpeg: btoa('one'), w: 16, h: 9 }, { seq: 4 }, { error: 'link' }, { seq: 6, jpeg: btoa('two'), w: 16, h: 9 }, { ended: 'right' }]);
    await x.live.start('2');
    expect(x.calls.open).toHaveBeenCalledWith('screen', '2');
    expect(x.states.map(s => s.is)).toEqual(['opening', 'asked', 'asked', 'live', 'ended']);
    expect(x.pictures).toEqual(['one 16x9', 'two 16x9']);
    expect(x.calls.next.mock.calls.map(c => c[1])).toEqual([0, 4, 4, 4, 6]);
  });

  it('closes the view when it stops or another begins', async () => {
    const x = setup([{ state: 'live', watch: ID }, { state: 'live', watch: 'b'.repeat(32) }], []);
    void x.live.start('1');
    await flushPromises();
    void x.live.start('2');
    await flushPromises();
    expect(x.calls.close).toHaveBeenLastCalledWith(ID);
    x.live.stop();
    expect(x.calls.close).toHaveBeenLastCalledWith('b'.repeat(32));
    expect(x.states.at(-1)).toEqual({ is: 'off' });
  });

  it('gives a refusal as the end', async () => {
    const x = setup([{ error: 'forbidden' }], []);
    await x.live.start('1');
    expect(x.states.at(-1)).toEqual({ is: 'ended', why: 'forbidden' });
  });

  it('reads only answers of their shape', () => {
    expect(decodeWatchOpen({ state: 'live', watch: '../x' })).toBeNull();
    expect(decodeWatchOpen({ state: 'live', watch: ID })).toEqual({ state: 'live', watch: ID });
    expect(decodeWatchNext({ seq: 1, jpeg: '<svg>', w: 1, h: 1 })).toEqual({ seq: 1 });
    expect(decodeWatchNext({ seq: 1, jpeg: 'AAAA', w: 99999, h: 1 })).toEqual({ seq: 1 });
    expect(decodeDisplays({ displays: [{ n: 1, w: 800, h: 600 }, { n: 0 }] })).toEqual({ displays: [{ n: 1, w: 800, h: 600, primary: false }] });
    expect([...samplesOf(bytesOf(btoa('\x00\x40\x00\xc0')))]).toEqual([0.5, -0.5]);
  });

  it('stands above the devices in the management section', async () => {
    const session = fakeSession({ chats: [], manage: ['machines'], features: ['manage', 'machines'] });
    const w = mount(ManageScreen, { props: { session, openLink: () => undefined }, global: { plugins: [ui] } });
    await flushPromises();
    expect(session.calls.manage).toHaveBeenCalledWith({ kind: 'agent', section: 'machines', devices: true });
    expect(w.findAll('[data-manage-place="a.machines"]')).toHaveLength(1);
    expect(w.find('[data-machines]').exists()).toBe(true);
    w.unmount();
  });

  it('opens under the machine, lets choose the monitor, and ends with the place', async () => {
    const session = fakeSession({ chats: [] });
    const row: MachineRow = { id: 3, name: 'desk', os: 'windows', status: 'active', online: true, holder: '', folder: '', shares: [], skills: 0, skillsWaiting: 0, lastSeen: null, can: [], blocked: false,
      live: ['screen', 'mic', 'system', 'both'], asks: false, watchers: [{ member: 7, name: 'Vera (#7)', kind: 'screen', decision: 'always' }] };
    session.calls.machines.mockResolvedValue({ context: 'member:5', items: [row] });
    session.calls.machineDisplays.mockResolvedValue({ displays: [{ n: 1, w: 1920, h: 1080, primary: true }, { n: 2, w: 800, h: 600, primary: false }] });
    session.calls.machineWatchOpen.mockResolvedValue({ state: 'live', watch: ID });
    session.calls.machineWatchNext.mockReturnValue(new Promise(() => undefined));
    const w = mount(MachinesList, { props: { session, context: 'member:5' }, global: { plugins: [ui] }, attachTo: document.body });
    await flushPromises();
    await w.get('[data-machine-watcher] button').trigger('click');
    expect(session.calls.machineWatcherForget).toHaveBeenCalledWith(3, 7, 'screen');
    await w.get('[data-machine-look="screen"]').trigger('click');
    await flushPromises();
    expect(session.calls.machineWatchOpen).toHaveBeenCalledWith('member:5', 3, 'screen', '1');
    expect(w.find('[data-live-display]').exists()).toBe(true);
    expect(w.find('[data-live-source]').exists()).toBe(true);
    await w.get('[data-live-close]').trigger('click');
    expect(session.calls.machineWatchClose).toHaveBeenCalledWith(ID);
    w.unmount();
  });
});
