// The windows of the client app of a member as the server keeps them (`windows` in the features): what each shows —
// its view, its project, the chats of its tabs, the one open — and where it stands: the frame of the screen it was on
// and its place there in shares of that screen. The same on every device of the member; a window read back is
// untrusted (another device wrote it) and is checked here again.
// spec: brief/client-app.md#окна-приложения (main repository)
import { isObj } from './guard.js';

export const MAIN_WINDOW = 'main';
export const MAX_WINDOWS = 16;
export const MAX_TABS = 64;
const WINDOW_ID = /^[a-z0-9-]{1,32}$/;

export type WindowView = 'chat' | 'console';
/** where a window stands: the frame of its screen in pixels of the desktop, its place on it in shares (0..1) */
export type WindowPlace = {
  screen: { x: number; y: number; w: number; h: number };
  x: number;
  y: number;
  w: number;
  h: number;
  maximized: boolean;
};
export type AppWindowRecord = {
  id: string;
  view: WindowView;
  project: number | null;
  chats: string[];
  active: string | null;
  place: WindowPlace | null;
};

export const validWindowId = (v: unknown): v is string => typeof v === 'string' && WINDOW_ID.test(v);

const share = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
const pixels = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && Math.abs(v) <= 100_000 ? v : null);

/** a file of a source is named by its path (the bound of the server) */
export const MAX_PANE = 1200;

export function decodePlace(v: unknown): WindowPlace | null {
  if (!isObj(v) || !isObj(v.screen)) {
    return null;
  }
  const [sx, sy, sw, sh] = [pixels(v.screen.x), pixels(v.screen.y), pixels(v.screen.w), pixels(v.screen.h)];
  const [x, y, w, h] = [share(v.x), share(v.y), share(v.w), share(v.h)];
  if (sx === null || sy === null || sw === null || sh === null || sw < 1 || sh < 1 || x === null || y === null || w === null || h === null || w < 0.05 || h < 0.05) {
    return null;
  }
  return { screen: { x: sx, y: sy, w: sw, h: sh }, x, y, w, h, maximized: v.maximized === true };
}

export function decodeWindow(v: unknown): AppWindowRecord | null {
  if (!isObj(v) || !validWindowId(v.id)) {
    return null;
  }
  const view: WindowView = v.view === 'console' ? 'console' : 'chat';
  const project = typeof v.project === 'number' && Number.isSafeInteger(v.project) && v.project > 0 ? v.project : null;
  const chats = Array.isArray(v.chats)
    ? [...new Set(v.chats.filter((c): c is string => typeof c === 'string' && c !== '' && c.length <= MAX_PANE))].slice(0, MAX_TABS)
    : [];
  const active = typeof v.active === 'string' && chats.includes(v.active) ? v.active : null;
  return { id: v.id, view, project, chats, active, place: decodePlace(v.place) };
}

/** The windows of an answer of `windows.list`, the first one first; null — not an answer. */
export function decodeWindows(v: unknown): AppWindowRecord[] | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  const out: AppWindowRecord[] = [];
  for (const item of v.items.slice(0, MAX_WINDOWS)) {
    const w = decodeWindow(item);
    if (w !== null && !out.some(o => o.id === w.id)) {
      out.push(w);
    }
  }
  return out.sort((a, b) => Number(b.id === MAIN_WINDOW) - Number(a.id === MAIN_WINDOW));
}

/** The window as an answer of `windows.put` gives it back. */
export function decodeKeptWindow(v: unknown): AppWindowRecord | null {
  return isObj(v) ? decodeWindow(v.window) : null;
}
