// What a person does with the picture of a tab, as the events the page gets: a point of the picture is a point of the
// page, a key goes with its place on the keyboard, a text of a phone keyboard by what changed. Packs go one after
// another, so the page gets them in their order.
// spec: brief/internet.md#управление-вкладкой (main repository)
import type { BrowserEvent } from '../protocol/index.js';

/** the page a picture shows, in its own pixels */
export const VIEW = { width: 1280, height: 900 } as const;
const EVENTS_MAX = 64;
const TEXT_MAX = 4000;

export interface Box { left: number; top: number; width: number; height: number }

/** The point of the page under a point of the screen; null — past the picture. `clamp` — the nearest one: a drag went out. */
export function pointOf(box: Box, x: number, y: number, clamp = false): { x: number; y: number } | null {
  if (box.width <= 0 || box.height <= 0) {
    return null;
  }
  const at = { x: ((x - box.left) / box.width) * VIEW.width, y: ((y - box.top) / box.height) * VIEW.height };
  if (!clamp && (at.x < 0 || at.y < 0 || at.x >= VIEW.width || at.y >= VIEW.height)) {
    return null;
  }
  return { x: Math.min(VIEW.width - 1, Math.max(0, Math.round(at.x))), y: Math.min(VIEW.height - 1, Math.max(0, Math.round(at.y))) };
}

export const modsOf = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): number =>
  (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);

/** A key of a person: an event for the page, a deed of this panel, or null — the browser of the person keeps it. */
export type KeyDeed = { is: 'send'; event: BrowserEvent } | { is: 'copy' | 'cut' | 'paste' | 'back' | 'forward' | 'reload' | 'leave' };
export function keyDeed(e: Pick<KeyboardEvent, 'type' | 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'> & { altGraph?: boolean }): KeyDeed | null {
  const kind = e.type === 'keyup' ? 'up' : 'down';
  const command = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (kind === 'down') {
    if (e.code === 'Escape' && e.shiftKey) {
      return { is: 'leave' };
    }
    if (command && !e.shiftKey && (e.code === 'KeyC' || e.code === 'KeyX' || e.code === 'KeyV' || e.code === 'KeyR')) {
      return { is: e.code === 'KeyC' ? 'copy' : e.code === 'KeyX' ? 'cut' : e.code === 'KeyV' ? 'paste' : 'reload' };
    }
    if (e.code === 'F5') {
      return { is: 'reload' };
    }
    if (e.altKey && !e.ctrlKey && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      return { is: e.code === 'ArrowLeft' ? 'back' : 'forward' };
    }
  }
  if (/^F\d{1,2}$/.test(e.code) || e.key === 'Dead' || e.key === 'Process' || e.key === 'Unidentified' || e.key === '') {
    return null;
  }
  const letter = [...e.key].length === 1;
  // a letter typed with AltGr is a letter, not a combination
  if (letter && e.altGraph === true) {
    return kind === 'down' ? { is: 'send', event: { type: 'text', text: e.key } } : null;
  }
  if (e.code === '') {
    return kind === 'up' || !letter ? null : { is: 'send', event: { type: 'text', text: e.key } };
  }
  return e.key.length > 24 || !/^[A-Za-z0-9]{1,24}$/.test(e.code) ? null : { is: 'send', event: { type: 'key', kind, key: e.key, code: e.code, mods: modsOf(e) } };
}

const press = (key: string, code: string): BrowserEvent[] => [{ type: 'key', kind: 'down', key, code, mods: 0 }, { type: 'key', kind: 'up', key, code, mods: 0 }];

/** A text for the page: a break of a line is the key Enter only where a person pressed it, a pasted one stays a text. */
export function textEvents(text: string): BrowserEvent[] {
  const out: BrowserEvent[] = [];
  const letters = [...text];
  for (let at = 0, part = ''; at <= letters.length; at++) {
    const next = letters[at];
    if (part !== '' && (next === undefined || part.length + next.length > TEXT_MAX)) {
      out.push({ type: 'text', text: part });
      part = '';
    }
    part += next ?? '';
  }
  return out;
}

/** The keyboard of a phone names no keys: what it did is seen by how the text of the field changed. */
export function changeEvents(before: string, after: string): BrowserEvent[] {
  const [a, b] = [[...before], [...after]];
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) {
    same++;
  }
  const out: BrowserEvent[] = [];
  for (let n = a.length; n > same; n--) {
    out.push(...press('Backspace', 'Backspace'));
  }
  b.slice(same).join('').split('\n').forEach((line, i) => {
    out.push(...(i > 0 ? press('Enter', 'Enter') : []), ...textEvents(line));
  });
  return out;
}

export interface Sender {
  send(events: BrowserEvent[]): void;
  /** the pack on its way and what waits are gone for good */
  stop(): void;
}

/** Sends packs one after another; moves and turns of the wheel that wait become one. */
export function createSender(post: (events: BrowserEvent[]) => Promise<unknown>, later: (fn: () => void) => void = fn => void setTimeout(fn, 25)): Sender {
  let waiting: BrowserEvent[] = [];
  let busy = false;
  let stopped = false;
  const pump = async (): Promise<void> => {
    while (!stopped && waiting.length > 0) {
      await post(waiting.splice(0, EVENTS_MAX)).catch(() => undefined);
    }
    busy = false;
  };
  return {
    send(events) {
      for (const e of events) {
        const last = waiting.at(-1);
        if (e.type === 'mouse' && last?.type === 'mouse' && e.kind === last.kind && (e.kind === 'move' || e.kind === 'wheel')) {
          waiting[waiting.length - 1] = e.kind === 'move' ? e : { ...e, dx: turn((last.dx ?? 0) + (e.dx ?? 0)), dy: turn((last.dy ?? 0) + (e.dy ?? 0)) };
        } else {
          waiting.push(e);
        }
      }
      if (!busy && !stopped && waiting.length > 0) {
        busy = true;
        later(() => void pump());
      }
    },
    stop() {
      stopped = true;
      waiting = [];
    },
  };
}

const turn = (n: number): number => Math.round(Math.min(5000, Math.max(-5000, n)));
/** The turn of a wheel in pixels of the page. */
export const wheelOf = (e: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode'>): { dx: number; dy: number } => {
  const one = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? VIEW.height : 1;
  return { dx: turn(e.deltaX * one), dy: turn(e.deltaY * one) };
};

/** What was typed into the address: an address without a scheme is one of https. */
export const addressOf = (typed: string): string => {
  const text = typed.trim();
  return text === '' || /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text;
};
