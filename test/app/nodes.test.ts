import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NODES_KEY, useSidebarNodes } from '../../src/app/nodes.js';
import { memoryStorage } from '../../src/settings/index.js';
import { noticeReceived } from '../../src/state/index.js';
import { fakeSession } from '../chat/fake-session.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const withNodes = (features: string[], nodes: Record<string, boolean> = {}) => {
  const session = fakeSession({ features });
  const sidebarNodes = vi.fn(() => Promise.resolve({ nodes, version: 3 }));
  const putSidebarNodes = vi.fn((_n: Record<string, boolean>) => Promise.resolve(4));
  Object.assign(session, { sidebarNodes, putSidebarNodes });
  return { session, sidebarNodes, putSidebarNodes };
};

describe('the open nodes of the list', () => {
  it('reads them from the server and writes a change a second later, once', async () => {
    const { session, putSidebarNodes } = withNodes(['sidebar'], { 'project:2': true });
    const store = useSidebarNodes(session, memoryStorage());
    await flushPromises();
    expect(store.nodes.value).toEqual({ 'project:2': true });
    store.set('project:3', true);
    store.set('none', false);
    expect(putSidebarNodes).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(putSidebarNodes).toHaveBeenCalledTimes(1);
    expect(putSidebarNodes).toHaveBeenCalledWith({ 'project:2': true, 'project:3': true, none: false });
    store.stop();
  });

  it('reads them again when another device changed them', async () => {
    const { session, sidebarNodes } = withNodes(['sidebar'], { 'project:2': true });
    const store = useSidebarNodes(session, memoryStorage());
    await flushPromises();
    sidebarNodes.mockResolvedValueOnce({ nodes: { 'project:2': false }, version: 5 });
    session.set(s => noticeReceived(s, 'main', { type: 'sidebar.changed', version: 5 }));
    await flushPromises();
    expect(store.nodes.value).toEqual({ 'project:2': false });
    store.stop();
  });

  it('keeps them on the device when the server keeps none', async () => {
    const storage = memoryStorage({ [NODES_KEY]: '{"project:7":true,"x":1}' });
    const { session, sidebarNodes } = withNodes([]);
    const store = useSidebarNodes(session, storage);
    await flushPromises();
    expect(store.nodes.value).toEqual({ 'project:7': true });
    store.set('none', false);
    vi.advanceTimersByTime(1000);
    expect(JSON.parse(storage.get(NODES_KEY)!)).toEqual({ 'project:7': true, none: false });
    expect(sidebarNodes).not.toHaveBeenCalled();
    store.stop();
  });

  it('writes a change still waiting when the list goes', async () => {
    const { session, putSidebarNodes } = withNodes(['sidebar']);
    const store = useSidebarNodes(session, memoryStorage());
    await flushPromises();
    store.set('project:2', true);
    store.stop();
    expect(putSidebarNodes).toHaveBeenCalledWith({ 'project:2': true });
  });
});
