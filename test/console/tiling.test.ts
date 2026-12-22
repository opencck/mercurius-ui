import { describe, expect, it, vi } from 'vitest';
import type { DockviewApi } from 'dockview-vue';
import { followGroups, relayout } from '../../src/console/tiling';

/** A dockview as far as the tiling asks it: its sizes, its layout and the events of its groups. */
function dock(width = 1920, height = 860) {
  const on: Record<'add' | 'remove', (() => void)[]> = { add: [], remove: [] };
  const layout = vi.fn();
  const api = {
    width, height, layout,
    onDidAddGroup: (f: () => void) => { on.add.push(f); return { dispose: () => undefined }; },
    onDidRemoveGroup: (f: () => void) => { on.remove.push(f); return { dispose: () => undefined }; },
  } as unknown as DockviewApi;
  return { api, layout, tell: (what: 'add' | 'remove') => on[what].forEach(f => f()) };
}
const frame = (): Promise<void> => new Promise(done => requestAnimationFrame(() => done()));

describe('the measuring of the tiling', () => {
  it('is done again when a group goes or comes: the pane next to it takes its place', async () => {
    for (const what of ['remove', 'add'] as const) {
      const d = dock();
      followGroups(d.api, () => true);
      d.tell(what);
      expect(d.layout).not.toHaveBeenCalled();
      await frame();
      expect(d.layout).toHaveBeenCalledExactlyOnceWith(1920, 860, true);
    }
  });

  it('leaves alone a tiling that is gone or not on screen', async () => {
    const gone = dock();
    relayout(gone.api, () => false);
    const hidden = dock(0, 0);
    relayout(hidden.api, () => true);
    await frame();
    expect(gone.layout).not.toHaveBeenCalled();
    expect(hidden.layout).not.toHaveBeenCalled();
  });
});
