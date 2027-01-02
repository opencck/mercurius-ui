// spec: brief/client-app.md#окна-приложения (main repository)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createAppWindow, webWindowHost, type AppWindow, type WindowChannel, type WindowHost } from '../../src/app/windows.js';
import type { AppWindowRecord } from '../../src/protocol/windows.js';
import { memoryStorage } from '../../src/settings/index.js';
import { chatsLoaded, connectionChanged, listRead, projectsLoaded, windowKept, windowRemoved, windowsLoaded } from '../../src/state/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

type Signal = Parameters<WindowChannel['post']>[0];

/** The channel of one device: what a window posts, the others hear (not the one that posted). */
function bus() {
  const ears = new Set<{ fn: (s: Signal) => void; owner: object }>();
  return (owner: object): WindowChannel => ({
    post: (s) => queueMicrotask(() => {
      for (const ear of [...ears]) {
        if (ear.owner !== owner) {
          ear.fn(s);
        }
      }
    }),
    listen(fn) {
      const ear = { fn, owner };
      ears.add(ear);
      return () => ears.delete(ear);
    },
  });
}

function host(id: string, o: Partial<WindowHost> = {}): WindowHost {
  return {
    id, places: true, dragOut: true,
    open: vi.fn(), focus: vi.fn(), close: vi.fn(),
    pointer: vi.fn(() => Promise.resolve(null)), place: vi.fn(() => Promise.resolve(null)), setPlace: vi.fn(), onMoved: () => () => {},
    closeOther: vi.fn(), onClosed: () => () => {},
    ...o,
  };
}

/** A session of a fake whose windows live in its state, as the real one keeps them. */
function session(items: AppWindowRecord[] = []) {
  const s = fakeSession({ chats: [chat('ws:a'), chat('ws:b')], features: ['windows'] });
  s.state.value = windowsLoaded(s.state.value, 'main', items);
  const removeWindow = vi.fn((id: string) => {
    s.state.value = windowRemoved(s.state.value, 'main', id);
    return Promise.resolve(true);
  });
  return Object.assign(s, {
    putWindow: vi.fn((w: AppWindowRecord) => {
      s.state.value = windowKept(s.state.value, 'main', w);
      return Promise.resolve(w);
    }),
    removeWindow,
    windows: vi.fn(() => Promise.resolve(s.agent.value.windows.items)),
    spies: { removeWindow },
  });
}

const rec = (id: string, chats: string[], o: Partial<AppWindowRecord> = {}): AppWindowRecord => ({ id, view: 'chat', project: null, chats, active: chats.at(-1) ?? null, place: null, ...o });
const settle = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

let made: AppWindow[] = [];
afterEach(() => {
  for (const w of made) {
    w.dispose();
  }
  made = [];
  vi.useRealTimers();
});

describe('windows of the app', () => {
  it('gives a tab to another open window, which takes it; the emptied window goes', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a']), rec('w2', ['ws:b'])]);
    const channel = bus();
    const hostMain = host('main');
    const host2 = host('w2');
    const main = createAppWindow({ session: s, host: hostMain, view: 'chat', channel: channel({}), storage: memoryStorage() });
    const second = createAppWindow({ session: s, host: host2, view: 'chat', channel: channel({}), storage: memoryStorage() });
    made = [main, second];
    const taken = vi.fn();
    second.onTaken(taken);

    await second.give('ws:b', 'main');
    expect(main.self.value).toMatchObject({ chats: ['ws:a', 'ws:b'], active: 'ws:b' });
    expect(second.self.value.chats).toEqual([]);
    expect(taken).toHaveBeenCalledWith('ws:b');
    await settle(500);
    expect(s.spies.removeWindow).toHaveBeenCalledWith('w2');
    expect(host2.close).toHaveBeenCalled();
    expect(hostMain.close).not.toHaveBeenCalled();
  });

  it('keeps its tabs when another device writes the same window with its own', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a', 'jobs:member:1'], { view: 'console' })]);
    const main = createAppWindow({ session: s, host: host('main'), view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    const taken = vi.fn();
    main.onTaken(taken);
    await settle(1500);
    // the desktop app of the same member keeps its first window as `main` too, with other tabs
    s.state.value = windowKept(s.state.value, 'main', rec('main', ['ws:b'], { view: 'console' }));
    await settle(1500);
    expect(taken).not.toHaveBeenCalled();
    expect(main.self.value.chats).toEqual(['ws:a', 'jobs:member:1']);
  });

  it('lets a tab go that another window of the member now holds', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a', 'ws:b'], { view: 'console' })]);
    const main = createAppWindow({ session: s, host: host('main'), view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    const taken = vi.fn();
    main.onTaken(taken);
    await settle(1500);
    s.state.value = windowKept(s.state.value, 'main', rec('w2', ['ws:b'], { view: 'console' }));
    s.state.value = windowKept(s.state.value, 'main', rec('main', ['ws:a'], { view: 'console' }));
    await settle(1500);
    expect(taken).toHaveBeenCalledWith('ws:b');
    expect(main.self.value.chats).toEqual(['ws:a']);
  });

  // spec: brief/client-app.md#вкладки-удалённых-чатов (main repository)
  it('drops the tabs of deleted chats by a list read from the agent, and by no other', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:c1', 'ws:c2', 'ws:p1', 'telegram:-100:5', 'jobs:member:1'], { view: 'console' })]);
    const main = createAppWindow({ session: s, host: host('main'), view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    const taken = vi.fn();
    main.onTaken(taken);
    s.state.value = chatsLoaded(s.state.value, 'main', [chat('ws:c1')]);
    await settle(1500);
    expect(main.self.value.chats, 'a list of the device or of a chat made here takes nothing away').toContain('ws:c2');
    s.state.value = listRead(s.state.value, 'main', 'chats');
    await settle(1500);
    expect(main.self.value.chats).toEqual(['ws:c1', 'ws:p1', 'telegram:-100:5', 'jobs:member:1']);
    expect(taken).toHaveBeenCalledExactlyOnceWith('ws:c2');
    s.state.value = connectionChanged(s.state.value, 'main', 'offline', 'network');
    expect(s.agent.value.fresh).toEqual({ chats: false, projects: false });
  });

  it('closes another window of a project that is no more, never the first one', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a'], { project: 7 }), rec('w2', ['ws:b'], { project: 7 })]);
    const hosts = [host('main'), host('w2')];
    made = hosts.map(h => createAppWindow({ session: s, host: h, view: 'chat', channel: bus()({}), storage: memoryStorage() }));
    await settle(100);
    expect(hosts[1]!.close).not.toHaveBeenCalled();
    s.state.value = listRead(projectsLoaded(s.state.value, 'main', []), 'main', 'projects');
    await settle(100);
    expect(s.spies.removeWindow).toHaveBeenCalledWith('w2');
    expect(hosts[1]!.close).toHaveBeenCalled();
    expect(hosts[0]!.close).not.toHaveBeenCalled();
  });

  it('opens a new window for a tab dragged out of every window, at the point it was let go', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a', 'ws:b'], { view: 'console' })]);
    const hostMain = host('main', { pointer: vi.fn(() => Promise.resolve({ at: { x: 2400, y: 300 }, over: false })) });
    const main = createAppWindow({ session: s, host: hostMain, view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    const data = new Map<string, string>();
    main.dragStart({ dataTransfer: { setData: (k: string, v: string) => data.set(k, v) } } as unknown as DragEvent, 'ws:b');
    main.dragEnd('ws:b');
    await settle(1000);
    const fresh = s.agent.value.windows.items.find(w => w.id !== 'main');
    expect(fresh).toMatchObject({ view: 'console', chats: ['ws:b'], active: 'ws:b' });
    expect(hostMain.open).toHaveBeenCalledWith(fresh!.id, { x: 2400, y: 300 }, null);
    expect(main.self.value.chats).toEqual(['ws:a']);
    expect(hostMain.close).not.toHaveBeenCalled();
  });

  it('takes a file of its own tree that is no tab yet, and opens a new window with it when let go outside', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a'], { view: 'console' })]);
    const hostMain = host('main', { pointer: vi.fn(() => Promise.resolve({ at: { x: 2400, y: 300 }, over: false })) });
    const main = createAppWindow({ session: s, host: hostMain, view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    const file = 'file:text:sandbox:project:3:/a.md';
    const data = new Map<string, string>();
    const transfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? '' } as unknown as DataTransfer;
    main.dragStart({ dataTransfer: transfer } as unknown as DragEvent, file, true);
    expect(main.dropped(transfer)).toEqual({ chat: file, from: 'main' });
    main.dragEnd(file);
    expect(main.dropped(transfer), 'only while it is dragged').toBeNull();
    await settle(1000);
    expect(s.agent.value.windows.items.find(w => w.id !== 'main')).toMatchObject({ view: 'console', chats: [file] });
    expect(main.self.value.chats).toEqual(['ws:a']);
    main.dragStart({ dataTransfer: transfer } as unknown as DragEvent, file, true);
    main.took(file, 'main');
    await settle(1000);
    expect(main.self.value.chats).toEqual(['ws:a', file]);
  });

  it('keeps a tab let go over a window of the app, and a drop taken by another window is not doubled', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a', 'ws:b']), rec('w2', ['ws:x'])]);
    const channel = bus();
    const hostMain = host('main', { pointer: vi.fn(() => Promise.resolve({ at: { x: 10, y: 10 }, over: true })) });
    const main = createAppWindow({ session: s, host: hostMain, view: 'chat', channel: channel({}), storage: memoryStorage() });
    const second = createAppWindow({ session: s, host: host('w2'), view: 'chat', channel: channel({}), storage: memoryStorage() });
    made = [main, second];
    const data = new Map<string, string>();
    const transfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? '', types: [...data.keys()] };
    main.dragStart({ dataTransfer: transfer } as unknown as DragEvent, 'ws:b');
    const got = second.dropped({ ...transfer, types: [...data.keys()] } as unknown as DataTransfer);
    expect(got).toEqual({ chat: 'ws:b', from: 'main' });
    second.took(got!.chat, got!.from);
    main.dragEnd('ws:b');
    await settle(1000);
    expect(second.self.value.chats).toEqual(['ws:x', 'ws:b']);
    expect(main.self.value.chats).toEqual(['ws:a']);
    // only the other window brought up at the start: no new one
    expect(hostMain.open).toHaveBeenCalledTimes(1);
    expect(hostMain.open).toHaveBeenCalledWith('w2', null, null);
    expect(main.dropped({ ...transfer, types: [...data.keys()] } as unknown as DataTransfer)).toBeNull();
  });

  it('brings up the other windows at their places when the first one starts', () => {
    const place = { screen: { x: 1920, y: 0, w: 2560, h: 1400 }, x: 0, y: 0, w: 0.5, h: 1, maximized: false };
    const s = session([rec('main', [], { place }), rec('w2', ['ws:b'], { place })]);
    const hostMain = host('main');
    made = [createAppWindow({ session: s, host: hostMain, view: 'chat', channel: bus()({}), storage: memoryStorage() })];
    expect(hostMain.setPlace).toHaveBeenCalledWith(place);
    expect(hostMain.open).toHaveBeenCalledWith('w2', null, place);
  });

  it('offers in the web only the windows open on this device', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', ['ws:a']), rec('w2', ['ws:b']), rec('w3', [])]);
    const channel = bus();
    const main = createAppWindow({ session: s, host: host('main', { places: false }), view: 'chat', channel: channel({}), storage: memoryStorage() });
    const second = createAppWindow({ session: s, host: host('w2', { places: false }), view: 'chat', channel: channel({}), storage: memoryStorage() });
    made = [main, second];
    await settle(10);
    expect(main.reachable.value.map(w => w.id)).toEqual(['w2']);
    second.dispose();
    await settle(10);
    expect(main.reachable.value).toEqual([]);
  });

  it('a new window waits for the record its opener writes, and writes no blank one over it', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', [])]);
    const fresh = createAppWindow({ session: s, host: host('w-new'), view: 'chat', channel: bus()({}), storage: memoryStorage() });
    made = [fresh];
    await settle(1000);
    expect(fresh.ready.value).toBe(false);
    expect(s.agent.value.windows.items.map(w => w.id)).toEqual(['main']);
    s.state.value = windowKept(s.state.value, 'main', rec('w-new', ['ws:b'], { view: 'console' }));
    await settle(10);
    expect(fresh.ready.value).toBe(true);
    expect(fresh.self.value).toMatchObject({ view: 'console', chats: ['ws:b'] });
  });

  it('keeps the windows of each project: a switch closes those of the one before and opens those of the new one', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', [], { project: 1 }), rec('w-a', ['ws:a'], { project: 1 }), rec('w-b', ['ws:b'], { project: 2 })]);
    const posted: unknown[] = [];
    const hostMain = host('main');
    const main = createAppWindow({ session: s, host: hostMain, view: 'console', channel: { post: x => posted.push(x), listen: () => () => {} }, storage: memoryStorage() });
    made = [main];
    expect(hostMain.open).toHaveBeenCalledTimes(1);
    expect(hostMain.open).toHaveBeenCalledWith('w-a', null, null);
    expect(main.reachable.value.map(w => w.id)).toEqual(['w-a']);

    main.place.set({ shown: null, project: 2 });
    await settle(10);
    expect(hostMain.closeOther).toHaveBeenCalledWith('w-a');
    expect(posted).toContainEqual({ kind: 'close', from: 'main', to: 'w-a' });
    expect(hostMain.open).toHaveBeenLastCalledWith('w-b', null, null);
    expect(main.reachable.value.map(w => w.id)).toEqual(['w-b']);
    // the windows of project 1 are kept for the next time
    await settle(1000);
    expect(s.agent.value.windows.items.map(w => w.id)).toEqual(['main', 'w-a', 'w-b']);
  });

  it('keeps the project it shows when its record was written by another device', async () => {
    const s = session([rec('main', ['ws:a'], { project: 1 })]);
    const items = s.agent.value.windows;
    s.set(st => ({ ...st, agents: { ...st.agents, main: { ...st.agents.main!, windows: { ...items, items: [], loaded: false } } } }));
    const main = createAppWindow({ session: s, host: host('main'), view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [main];
    main.place.set({ shown: null, project: 2 });
    s.set(st => ({ ...st, agents: { ...st.agents, main: { ...st.agents.main!, windows: { ...items, loaded: true } } } }));
    await nextTick();
    expect(main.self.value).toMatchObject({ chats: ['ws:a'], project: 2 });
  });

  it('another window belongs to the project of its record, whatever its views say before or after it is read', async () => {
    const s = session([rec('main', [], { project: 1 }), rec('w2', ['ws:a'], { project: 1 })]);
    const items = s.agent.value.windows;
    const windows = (over: object) => s.set(st => ({ ...st, agents: { ...st.agents, main: { ...st.agents.main!, windows: { ...items, ...over } } } }));
    windows({ items: [], loaded: false });
    const other = createAppWindow({ session: s, host: host('w2'), view: 'console', channel: bus()({}), storage: memoryStorage() });
    made = [other];
    other.place.set({ shown: null, project: null });
    windows({ loaded: true });
    await nextTick();
    expect(other.self.value.project).toBe(1);
    other.place.set({ shown: { kind: 'chat', id: 'ws:b' }, project: 2 });
    expect(other.self.value.project, 'a chat of another project opened here does not move the window').toBe(1);
    expect(other.place.get()).toEqual({ shown: { kind: 'chat', id: 'ws:b' }, project: 1 });
  });

  it('closes in the web the windows of the project left, kept', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', [], { project: 1 }), rec('w-a', ['ws:a'], { project: 1 })]);
    const posted: unknown[] = [];
    const main = createAppWindow({ session: s, host: host('main', { places: false }), view: 'chat', channel: { post: x => posted.push(x), listen: () => () => {} }, storage: memoryStorage() });
    made = [main];
    main.place.set({ shown: null, project: 2 });
    await settle(10);
    expect(posted).toContainEqual({ kind: 'close', from: 'main', to: 'w-a' });
  });

  it('forgets the windows left without tabs when the first window starts', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', []), rec('w-empty', []), rec('w2', ['ws:b'])]);
    made = [createAppWindow({ session: s, host: host('main'), view: 'chat', channel: bus()({}), storage: memoryStorage() })];
    await settle(10);
    expect(s.agent.value.windows.items.map(w => w.id)).toEqual(['main', 'w2']);
  });

  it('forgets a window the person closed, with its tabs', async () => {
    vi.useFakeTimers();
    const s = session([rec('main', []), rec('w2', ['ws:b'])]);
    let closed: ((id: string) => void) | null = null;
    const hostMain = host('main', { onClosed: (fn) => { closed = fn; return () => {}; } });
    made = [createAppWindow({ session: s, host: hostMain, view: 'chat', channel: bus()({}), storage: memoryStorage() })];
    closed!('w2');
    await settle(10);
    expect(s.agent.value.windows.items.map(w => w.id)).toEqual(['main']);
  });

  it('reads the window of a web page from its address', () => {
    expect(webWindowHost('?window=w-2').id).toBe('w-2');
    expect(webWindowHost('?window=../x').id).toBe('main');
    expect(webWindowHost('').id).toBe('main');
  });
});
