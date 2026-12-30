// The layout of the console view as the server keeps it: `{schema, panes: [{id, chat}], tree}`. The tree is the
// geometry of the tiling only — splits with their parts in shares of 1000 (not pixels, so it fits any window) and
// groups listing their panes; what a pane shows comes from `panes`. A layout read back is untrusted (another device,
// another version): it is checked, panes it does not list are dropped, the tree is put back into shape, and a broken
// one gives nothing rather than a half.
// spec: brief/client-app.md#раскладка-панелей (main repository)
// ref: references/hermes-agent/apps/desktop/src/components/pane-shell/tree/model.ts@e96221fa:L153-L217 (normalize) — пустые группы убираются, деление с одним ребёнком разворачивается; отступление: дерево dockview, доли — тысячные
import { isObj } from '../protocol/guard.js';
import { MAX_PANE } from '../protocol/windows.js';

export const LAYOUT_SCHEMA = 1;
/** the parts of a split add up to this */
export const SCALE = 1000;
/** as the server's bound of panes */
export const MAX_PANES = 64;
const MAX_DEPTH = 8;
const MAX_CHILDREN = 64;
const PANE_ID = /^[A-Za-z0-9_-]{1,40}$/;

export type Orientation = 'HORIZONTAL' | 'VERTICAL';
export type Leaf = { type: 'leaf'; id: string; views: string[]; active: string | null; size: number };
export type Branch = { type: 'branch'; children: LayoutNode[]; size: number };
export type LayoutNode = Leaf | Branch;
/** `zoom` — the size of the console in percent, as the member set it; absent — 100 */
export type Pane = { id: string; chat: string; zoom?: number };
export type LayoutTree = { orientation: Orientation; root: LayoutNode };
export type Envelope = { schema: number; panes: Pane[]; tree: LayoutTree };

/** The parts of the serialized dockview this module reads and writes. */
export type DockLeafData = { views: string[]; activeView?: string; id: string };
export type DockNode = { type: 'leaf' | 'branch'; data: DockLeafData | DockNode[]; size?: number; visible?: boolean };
export type DockPanel = { id: string; contentComponent?: string; title?: string; params?: Record<string, unknown>; renderer?: 'always' | 'onlyWhenVisible' };
export type DockJson = {
  grid: { root: DockNode; width: number; height: number; orientation: Orientation };
  panels: Record<string, DockPanel>;
  activeGroup?: string;
};

export const CONSOLE_COMPONENT = 'console';

/** the sizes a console steps through, percent; the server keeps a whole percent from 50 to 200 */
export const ZOOM_STEPS = [70, 80, 90, 100, 110, 125, 150, 175, 200];

/** The next size up (1) or down (-1) from `now`; the ends stay where they are. */
export function zoomStep(now: number, dir: 1 | -1): number {
  const next = dir === 1 ? ZOOM_STEPS.find(z => z > now) : [...ZOOM_STEPS].reverse().find(z => z < now);
  return next ?? (dir === 1 ? ZOOM_STEPS.at(-1)! : ZOOM_STEPS[0]!);
}

/** A zoom read from a layout: a whole percent within the bounds and not 100, else none. */
const readZoom = (v: unknown): number | undefined =>
  (typeof v === 'number' && Number.isInteger(v) && v >= ZOOM_STEPS[0]! - 20 && v <= ZOOM_STEPS.at(-1)! && v !== 100 ? v : undefined);

/** A pane with its zoom, in one order of keys: layouts are compared as text. */
const paneOf = (id: string, chat: string, zoom: number | undefined): Pane => (zoom === undefined ? { id, chat } : { id, chat, zoom });

/** The layout with the zooms the member set for its chats (100 — none). */
export function withZooms(env: Envelope, zooms: Readonly<Record<string, number>>): Envelope {
  return { ...env, panes: env.panes.map(p => paneOf(p.id, p.chat, readZoom(Object.hasOwn(zooms, p.chat) ? zooms[p.chat] : undefined))) };
}

let counter = 0;
/** A new id of a pane: short, unique on this device. */
export function paneId(): string {
  counter = (counter + 1) % 1_000_000;
  return 'p' + Date.now().toString(36) + counter.toString(36);
}

/** Parts of a split in shares: each a positive share, all together SCALE. */
function shares(sizes: number[]): number[] {
  const clean = sizes.map(s => (Number.isFinite(s) && s > 0 ? s : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    return sizes.map(() => Math.round(SCALE / sizes.length));
  }
  return clean.map(s => Math.max(1, Math.round((s / sum) * SCALE)));
}

/** Puts a tree into shape: no empty groups, no split of one part, parts in shares. Null — nothing is left. */
export function normalize(node: LayoutNode): LayoutNode | null {
  if (node.type === 'leaf') {
    if (node.views.length === 0) {
      return null;
    }
    const active = node.active !== null && node.views.includes(node.active) ? node.active : node.views[0]!;
    return { ...node, active };
  }
  const children = node.children.map(normalize).filter((c): c is LayoutNode => c !== null);
  if (children.length === 0) {
    return null;
  }
  if (children.length === 1) {
    return { ...children[0]!, size: node.size };
  }
  const parts = shares(children.map(c => c.size));
  return { type: 'branch', size: node.size, children: children.map((c, i) => ({ ...c, size: parts[i]! })) };
}

/** The geometry of a live dockview and its panes, as the server keeps it. */
export function fromDockview(json: DockJson): Envelope {
  const panes: Pane[] = [];
  for (const p of Object.values(json.panels)) {
    const chat = p.params?.chat;
    if (typeof chat === 'string' && PANE_ID.test(p.id) && panes.length < MAX_PANES) {
      panes.push({ id: p.id, chat });
    }
  }
  const known = new Set(panes.map(p => p.id));
  const convert = (n: DockNode): LayoutNode => {
    if (n.type === 'leaf') {
      const d = n.data as DockLeafData;
      return { type: 'leaf', id: d.id, views: d.views.filter(v => known.has(v)), active: d.activeView ?? null, size: n.size ?? 0 };
    }
    return { type: 'branch', size: n.size ?? 0, children: (n.data as DockNode[]).map(convert) };
  };
  const root = normalize({ ...convert(json.grid.root), size: SCALE }) ?? emptyRoot();
  return { schema: LAYOUT_SCHEMA, panes: panes.filter(p => contains(root, p.id)), tree: { orientation: json.grid.orientation, root } };
}

const emptyRoot = (): LayoutNode => ({ type: 'branch', size: SCALE, children: [] });

function contains(node: LayoutNode, pane: string): boolean {
  return node.type === 'leaf' ? node.views.includes(pane) : node.children.some(c => contains(c, pane));
}

/** A layout for dockview to restore; each pane titled by its chat. */
export function toDockview(env: Envelope, title: (chat: string) => string): DockJson {
  const panels: Record<string, DockPanel> = Object.create(null) as Record<string, DockPanel>;
  for (const p of env.panes) {
    panels[p.id] = { id: p.id, contentComponent: CONSOLE_COMPONENT, title: title(p.chat), params: { chat: p.chat }, renderer: 'always' };
  }
  const convert = (n: LayoutNode): DockNode => (n.type === 'leaf'
    ? { type: 'leaf', size: n.size, data: { id: n.id, views: n.views, ...(n.active === null ? {} : { activeView: n.active }) } }
    : { type: 'branch', size: n.size, data: n.children.map(convert) });
  // dockview takes a split as its root: a single group goes in one of one part
  const root = env.tree.root.type === 'branch' ? env.tree.root : { type: 'branch' as const, size: SCALE, children: [{ ...env.tree.root, size: SCALE }] };
  return { grid: { root: convert(root), width: SCALE, height: SCALE, orientation: env.tree.orientation }, panels };
}

/** Reads a layout given by the server; null — not a layout of this client, or nothing left of it. */
export function readEnvelope(raw: unknown): Envelope | null {
  if (!isObj(raw) || raw.schema !== LAYOUT_SCHEMA || !Array.isArray(raw.panes) || !isObj(raw.tree)) {
    return null;
  }
  const panes: Pane[] = [];
  const seen = new Set<string>();
  for (const p of raw.panes.slice(0, MAX_PANES)) {
    if (isObj(p) && typeof p.id === 'string' && PANE_ID.test(p.id) && typeof p.chat === 'string' && p.chat !== '' && p.chat.length <= MAX_PANE && !seen.has(p.id)) {
      seen.add(p.id);
      panes.push(paneOf(p.id, p.chat, readZoom(p.zoom)));
    }
  }
  const orientation = raw.tree.orientation === 'VERTICAL' ? 'VERTICAL' : raw.tree.orientation === 'HORIZONTAL' ? 'HORIZONTAL' : null;
  const used = new Set<string>();
  const groups = new Set<string>();
  const read = (v: unknown, depth: number): LayoutNode | null => {
    if (!isObj(v) || depth > MAX_DEPTH) {
      return null;
    }
    const size = typeof v.size === 'number' && Number.isFinite(v.size) && v.size >= 0 ? v.size : 0;
    if (v.type === 'leaf') {
      // dockview keys its groups by id: a repeated one gets a new id
      const id = typeof v.id === 'string' && PANE_ID.test(v.id) && !groups.has(v.id) ? v.id : paneId();
      groups.add(id);
      // a pane is in one group only, and only if the layout lists it
      const views = Array.isArray(v.views) ? v.views.filter((x): x is string => typeof x === 'string' && seen.has(x) && !used.has(x)) : [];
      views.forEach(x => used.add(x));
      return { type: 'leaf', id, views, active: typeof v.active === 'string' ? v.active : null, size };
    }
    if (v.type === 'branch' && Array.isArray(v.children)) {
      return { type: 'branch', size, children: v.children.slice(0, MAX_CHILDREN).map(c => read(c, depth + 1)).filter((c): c is LayoutNode => c !== null) };
    }
    return null;
  };
  const read0 = read(raw.tree.root, 0);
  if (orientation === null || read0 === null) {
    return null;
  }
  // every pane closed: an empty layout, not a broken one
  const root = normalize({ ...read0, size: SCALE }) ?? emptyRoot();
  return { schema: LAYOUT_SCHEMA, panes: panes.filter(p => contains(root, p.id)), tree: { orientation, root } };
}

export type Preset = 'one' | 'columns' | 'grid';

/** A ready layout over the given chats: one pane, two columns, or a grid of two by two. */
export function preset(kind: Preset, chats: string[]): Envelope {
  const want = kind === 'one' ? 1 : kind === 'columns' ? 2 : 4;
  const panes = chats.slice(0, want).map(chat => ({ id: paneId(), chat }));
  const leaf = (p: Pane): Leaf => ({ type: 'leaf', id: 'g' + p.id, views: [p.id], active: p.id, size: 0 });
  let root: LayoutNode;
  if (panes.length <= 1 || kind === 'one') {
    root = panes.length === 0 ? emptyRoot() : { ...leaf(panes[0]!), size: SCALE };
  } else if (kind === 'columns' || panes.length < 4) {
    root = { type: 'branch', size: SCALE, children: panes.map(leaf) };
  } else {
    // rows of two: the root runs across, each column splits down
    root = { type: 'branch', size: SCALE, children: [
      { type: 'branch', size: 0, children: [leaf(panes[0]!), leaf(panes[2]!)] },
      { type: 'branch', size: 0, children: [leaf(panes[1]!), leaf(panes[3]!)] },
    ] };
  }
  const shaped = normalize(root) ?? emptyRoot();
  return { schema: LAYOUT_SCHEMA, panes: panes.filter(p => contains(shaped, p.id)), tree: { orientation: 'HORIZONTAL', root: shaped } };
}

/** The layout with one more pane showing `chat`, beside the others (to the right of all of them). */
export function withPane(env: Envelope, chat: string): Envelope {
  const pane = { id: paneId(), chat };
  const root = env.tree.root;
  const others = root.type === 'branch' ? root.children : [root];
  // the new pane takes as much as an average one of the others
  const size = others.length === 0 ? SCALE : others.reduce((n, c) => n + c.size, 0) / others.length;
  const leaf: Leaf = { type: 'leaf', id: 'g' + pane.id, views: [pane.id], active: pane.id, size };
  const children = [...others, leaf];
  const shaped = normalize({ type: 'branch', size: SCALE, children }) ?? leaf;
  return { schema: LAYOUT_SCHEMA, panes: [...env.panes, pane].filter(p => contains(shaped, p.id)), tree: { orientation: env.tree.orientation, root: shaped } };
}

/** The layout without the panes of the chats named; the rest keeps its shape. */
export function withoutChats(env: Envelope, gone: (chat: string) => boolean): Envelope {
  const left = new Set(env.panes.filter(p => !gone(p.chat)).map(p => p.id));
  const cut = (n: LayoutNode): LayoutNode => (n.type === 'leaf' ? { ...n, views: n.views.filter(v => left.has(v)) } : { ...n, children: n.children.map(cut) });
  return { ...env, panes: env.panes.filter(p => left.has(p.id)), tree: { ...env.tree, root: normalize(cut(env.tree.root)) ?? emptyRoot() } };
}

/** shares a split may differ by and still be the same: two windows of other sizes round to other thousandths */
const NEAR = 15;

/** Whether two tilings hold the same panes in the same places; `sizes` — of the same sizes too. The tab on screen is not a part of it. */
export function sameTiling(a: LayoutTree, b: LayoutTree, sizes = true): boolean {
  const same = (x: LayoutNode, y: LayoutNode, root: boolean): boolean => (root || !sizes || Math.abs(x.size - y.size) <= NEAR)
    && (x.type === 'leaf' ? y.type === 'leaf' && x.views.length === y.views.length && x.views.every((v, i) => v === y.views[i])
      : y.type === 'branch' && x.children.length === y.children.length && x.children.every((c, i) => same(c, y.children[i]!, false)));
  // a group alone stands in a split of one part or by itself
  const top = (n: LayoutNode): LayoutNode => (n.type === 'branch' && n.children.length === 1 ? n.children[0]! : n);
  const [x, y] = [top(a.root), top(b.root)];
  return (a.orientation === b.orientation || x.type === 'leaf') && same(x, y, true);
}

/**
 * What a layout another device wrote changes on this one: nothing, what stands in the panes, or the tiling itself. Which
 * tab is on screen is the matter of each device: two of them following each other in it would never come to rest.
 */
export function takes(mine: Envelope, theirs: Envelope): 'nothing' | 'panes' | 'tiling' {
  if (!sameTiling(mine.tree, theirs.tree)) {
    return 'tiling';
  }
  const now = new Map(mine.panes.map(p => [p.id, p]));
  return theirs.panes.every(p => now.get(p.id)?.chat === p.chat && now.get(p.id)?.zoom === p.zoom) ? 'nothing' : 'panes';
}

/** The layout with the tabs on screen as they are in `mine`, where it still has them. */
export function keepActive(env: Envelope, mine: Envelope): Envelope {
  const on = new Set<string>();
  const read = (n: LayoutNode): void => (n.type === 'leaf' ? void (n.active !== null && on.add(n.active)) : n.children.forEach(read));
  read(mine.tree.root);
  const put = (n: LayoutNode): LayoutNode => (n.type === 'leaf' ? { ...n, active: n.views.find(v => on.has(v)) ?? n.active } : { ...n, children: n.children.map(put) });
  return { ...env, tree: { ...env.tree, root: put(env.tree.root) } };
}

/** The chats of the panes of a layout, in the order of the panes. */
export const chatsOf = (env: Envelope): string[] => env.panes.map(p => p.chat);
