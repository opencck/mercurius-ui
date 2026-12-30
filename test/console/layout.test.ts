// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fromDockview, keepActive, normalize, preset, readEnvelope, sameTiling, SCALE, takes, toDockview, withPane, type Branch, type DockJson, type Envelope, type Leaf } from '../../src/console/layout.js';
import { withZooms, zoomStep } from '../../src/console/layout.js';

const dock: DockJson = {
  grid: {
    width: 1600, height: 900, orientation: 'HORIZONTAL',
    root: { type: 'branch', size: 900, data: [
      { type: 'leaf', size: 1200, data: { id: 'g1', views: ['pa', 'pb'], activeView: 'pb' } },
      { type: 'branch', size: 400, data: [
        { type: 'leaf', size: 300, data: { id: 'g2', views: ['pc'], activeView: 'pc' } },
        { type: 'leaf', size: 600, data: { id: 'g3', views: [] } },
      ] },
    ] },
  },
  panels: {
    pa: { id: 'pa', contentComponent: 'console', params: { chat: 'ws:c1' } },
    pb: { id: 'pb', contentComponent: 'console', params: { chat: 'ws:c2' } },
    pc: { id: 'pc', contentComponent: 'console', params: { chat: 'telegram:-1#7' } },
  },
};

describe('the layout of the console view', () => {
  it('keeps the geometry in shares, not pixels, and drops what is empty', () => {
    const env = fromDockview(dock);
    expect(env.panes).toEqual([{ id: 'pa', chat: 'ws:c1' }, { id: 'pb', chat: 'ws:c2' }, { id: 'pc', chat: 'telegram:-1#7' }]);
    const root = env.tree.root;
    expect(root.type).toBe('branch');
    if (root.type !== 'branch') return;
    expect(root.children.map(c => c.size)).toEqual([750, 250]);
    // the split of one group left after the empty one went is the group itself
    expect(root.children[1]).toMatchObject({ type: 'leaf', id: 'g2', views: ['pc'] });
    expect(root.children[0]).toMatchObject({ type: 'leaf', views: ['pa', 'pb'], active: 'pb' });
  });

  it('gives dockview back the same tiling with each pane titled by its chat', () => {
    const back = toDockview(fromDockview(dock), chat => 'T ' + chat);
    expect(back.grid).toMatchObject({ width: SCALE, height: SCALE, orientation: 'HORIZONTAL' });
    expect(back.panels.pb).toEqual({ id: 'pb', contentComponent: 'console', title: 'T ws:c2', params: { chat: 'ws:c2' }, renderer: 'always' });
    expect(fromDockview(back)).toEqual(fromDockview(dock));
  });

  it('gives dockview a split as the root, also for one console', () => {
    const one = toDockview(preset('one', ['ws:c1']), chat => chat);
    expect(one.grid.root.type).toBe('branch');
    expect(fromDockview(one).panes.map(p => p.chat)).toEqual(['ws:c1']);
  });

  it('reads a layout of the server as untrusted', () => {
    const env = fromDockview(dock);
    expect(readEnvelope(JSON.parse(JSON.stringify(env)))).toEqual(env);
    expect(readEnvelope({ ...env, schema: 2 })).toBeNull();
    expect(readEnvelope({ ...env, tree: { ...env.tree, orientation: 'DIAGONAL' } })).toBeNull();
    expect(readEnvelope('x')).toBeNull();

    // a pane the layout does not list, a pane in two groups, a bad id, a deep tree
    const evil = {
      schema: 1,
      panes: [{ id: 'pa', chat: 'ws:c1' }, { id: '../x', chat: 'ws:c9' }, { id: 'pz', chat: '' }],
      tree: { orientation: 'VERTICAL', root: { type: 'branch', size: 5, children: [
        { type: 'leaf', id: 'g1', views: ['pa', 'ghost', '__proto__'], size: -3 },
        { type: 'leaf', id: 'g2', views: ['pa'], size: Infinity },
      ] } },
    };
    const read = readEnvelope(evil);
    expect(read?.panes).toEqual([{ id: 'pa', chat: 'ws:c1' }]);
    expect(read?.tree.root).toMatchObject({ type: 'leaf', id: 'g1', views: ['pa'], active: 'pa', size: SCALE });

    let deep: unknown = { type: 'leaf', id: 'g', views: ['pa'], size: 1 };
    for (let i = 0; i < 20; i++) {
      deep = { type: 'branch', size: 1, children: [deep] };
    }
    // too deep: nothing of it is shown
    expect(readEnvelope({ schema: 1, panes: [{ id: 'pa', chat: 'ws:c1' }], tree: { orientation: 'HORIZONTAL', root: deep } })?.panes).toEqual([]);
    // a group id repeated: the second gets its own
    const twice = readEnvelope({ schema: 1, panes: [{ id: 'pa', chat: 'a' }, { id: 'pb', chat: 'b' }], tree: { orientation: 'HORIZONTAL', root: { type: 'branch', size: 1, children: [
      { type: 'leaf', id: 'g1', views: ['pa'], size: 1 }, { type: 'leaf', id: 'g1', views: ['pb'], size: 1 },
    ] } } });
    const ids = twice?.tree.root.type === 'branch' ? twice.tree.root.children.map(c => (c.type === 'leaf' ? c.id : '')) : [];
    expect(new Set(ids).size).toBe(2);
    // every pane closed: an empty layout, kept as it is
    expect(readEnvelope({ schema: 1, panes: [], tree: { orientation: 'HORIZONTAL', root: { type: 'branch', size: 1, children: [] } } })?.panes).toEqual([]);
  });

  it('makes ready layouts of one, two columns and a grid', () => {
    const chats = ['a', 'b', 'c', 'd', 'e'];
    expect(preset('one', chats).panes.map(p => p.chat)).toEqual(['a']);
    const cols = preset('columns', chats);
    expect(cols.panes.map(p => p.chat)).toEqual(['a', 'b']);
    expect(cols.tree.root.type === 'branch' && cols.tree.root.children.map(c => c.size)).toEqual([500, 500]);
    const grid: Envelope = preset('grid', chats);
    expect(grid.panes.map(p => p.chat)).toEqual(['a', 'b', 'c', 'd']);
    expect(grid.tree.root.type === 'branch' && grid.tree.root.children.every(c => c.type === 'branch')).toBe(true);
    expect(preset('grid', ['a']).tree.root).toMatchObject({ type: 'leaf' });
    expect(preset('grid', []).panes).toEqual([]);
  });

  it('puts a tree into shape', () => {
    expect(normalize({ type: 'branch', size: 1, children: [] })).toBeNull();
    expect(normalize({ type: 'leaf', id: 'g', views: ['a'], active: 'zz', size: 3 })).toMatchObject({ active: 'a' });
  });
});

// spec: brief/client-app.md#раскладка-панелей (main repository) — масштаб панели
describe('the zoom of a console', () => {
  it('steps through the sizes and stops at the ends', () => {
    expect(zoomStep(100, 1)).toBe(110);
    expect(zoomStep(100, -1)).toBe(90);
    expect(zoomStep(115, 1), 'from a size between the steps').toBe(125);
    expect(zoomStep(200, 1)).toBe(200);
    expect(zoomStep(70, -1)).toBe(70);
  });

  it('is kept with the pane and read back as untrusted', () => {
    const env = preset('columns', ['ws:c1', 'ws:c2']);
    const zoomed = withZooms(env, { 'ws:c1': 125, 'ws:c2': 100, 'ws:c9': 150 });
    expect(zoomed.panes.map(p => p.zoom)).toEqual([125, undefined]);
    expect(Object.keys(zoomed.panes[1]!), '100 is not written').toEqual(['id', 'chat']);
    expect(readEnvelope(JSON.parse(JSON.stringify(zoomed)))?.panes.map(p => p.zoom)).toEqual([125, undefined]);
    const raw = JSON.parse(JSON.stringify(zoomed)) as { panes: { zoom?: unknown }[] };
    for (const bad of [1000, 10, 1.5, '125', null]) {
      raw.panes[0]!.zoom = bad;
      expect(readEnvelope(raw)?.panes[0]?.zoom, String(bad)).toBeUndefined();
    }
    expect(withZooms(zoomed, {}).panes.every(p => p.zoom === undefined), 'a reset takes it away').toBe(true);
  });
});

describe('a layout another device wrote', () => {
  const leaf = (id: string, views: string[], active: string, size: number): Leaf => ({ type: 'leaf', id, views, active, size });
  const of = (active: string, sizes: [number, number] = [500, 500], chat = 'files:member:1', group = 'g1'): Envelope => ({
    schema: 1, panes: [{ id: 'p1', chat }, { id: 'p2', chat: 'commits:member:1' }, { id: 'p3', chat: 'ws:c1' }],
    tree: { orientation: 'HORIZONTAL', root: { type: 'branch', size: 1000, children: [leaf(group, ['p1', 'p2'], active, sizes[0]), leaf('g2', ['p3'], 'p3', sizes[1])] } },
  });

  it('changes nothing here when only the tab on its screen, a name of a group or a pixel is another', () => {
    expect(takes(of('p1'), of('p2'))).toBe('nothing');
    expect(takes(of('p1'), of('p1', [496, 504], undefined, 'other'))).toBe('nothing');
  });

  it('changes what stands in the panes without the tiling, or the tiling', () => {
    expect(takes(of('p1'), of('p2', undefined, 'files:project:3'))).toBe('panes');
    expect(takes(of('p1'), withZooms(of('p1'), { 'ws:c1': 125 }))).toBe('panes');
    expect(takes(of('p1'), of('p1', [300, 700]))).toBe('tiling');
    expect(takes(of('p1'), withPane(of('p1'), 'ws:c2'))).toBe('tiling');
  });

  it('keeps the tabs this device looks at', () => {
    const kept = keepActive(withPane(of('p1'), 'ws:c2'), of('p2'));
    const first = (kept.tree.root as Branch).children[0] as Leaf;
    expect(first.active).toBe('p2');
    expect(((kept.tree.root as Branch).children[2] as Leaf).active).toBe(kept.panes.at(-1)!.id);
  });

  it('is told from the same tiling measured in another window', () => {
    expect(sameTiling(of('p1').tree, of('p1', [300, 700]).tree)).toBe(false);
    expect(sameTiling(of('p1').tree, of('p1', [300, 700]).tree, false)).toBe(true);
  });
});
