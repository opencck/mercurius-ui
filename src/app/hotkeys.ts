// The keys of the app a person may change: what each does, the key it has from the start, and the keys of this device.
// A key is written as its modifiers and the code of the key (`Ctrl+Alt+KeyW`): the code names the place on the
// keyboard, so a key works in every layout. `Mod` is Ctrl or the command key of a Mac. Only what differs from the
// start is kept on the device; what was kept wrongly is dropped.
// spec: brief/client-app.md#горячие-клавиши (main repository)
// ref: references/hermes-agent/apps/desktop/src/lib/keybinds/combo.ts@e96221fa:L117-L135 (comboFromEvent) — a key
//      press while the input method composes, or of a modifier alone, is no key; taken. The key itself is the code
//      of the key and not its character: with a layout that is not Latin the character of Ctrl+K is not «k».
// ref: references/hermes-agent/apps/desktop/src/lib/keybinds/combo.ts@e96221fa:L295-L325 (actionAllowedInInput) — the
//      keys text is walked with stay with the input unless Alt is held over the main modifier; there they are kept
//      from firing while typing, here they are not given to an action at all, with the keys of the clipboard and of
//      undo.
import { reactive } from 'vue';
import { defaultStorage } from '../settings/index.js';
import type { SettingsStorage } from '../settings/index.js';

export type HotkeyId =
  | 'palette' | 'pane.next' | 'pane.prev' | 'pane.splitRight' | 'pane.splitBelow' | 'pane.close'
  | 'zoom.in' | 'zoom.out' | 'zoom.reset' | 'manage.search';
export type HotkeyGroup = 'console' | 'manage';

export interface HotkeyAction {
  id: HotkeyId;
  group: HotkeyGroup;
  /** the keys it has until the person changes them */
  defaults: readonly string[];
  /** the views it works in: two actions of different views may share a key */
  scope: 'console' | 'manage';
}

export const HOTKEY_ACTIONS: readonly HotkeyAction[] = [
  { id: 'palette', group: 'console', scope: 'console', defaults: ['Mod+KeyK'] },
  { id: 'pane.next', group: 'console', scope: 'console', defaults: ['Ctrl+Alt+ArrowRight', 'Ctrl+Alt+ArrowDown'] },
  { id: 'pane.prev', group: 'console', scope: 'console', defaults: ['Ctrl+Alt+ArrowLeft', 'Ctrl+Alt+ArrowUp'] },
  { id: 'pane.splitRight', group: 'console', scope: 'console', defaults: ['Ctrl+Alt+Backslash'] },
  { id: 'pane.splitBelow', group: 'console', scope: 'console', defaults: ['Ctrl+Alt+Minus'] },
  { id: 'pane.close', group: 'console', scope: 'console', defaults: ['Ctrl+Alt+KeyW'] },
  { id: 'zoom.in', group: 'console', scope: 'console', defaults: ['Mod+Equal', 'Mod+NumpadAdd'] },
  { id: 'zoom.out', group: 'console', scope: 'console', defaults: ['Mod+Minus', 'Mod+NumpadSubtract'] },
  { id: 'zoom.reset', group: 'console', scope: 'console', defaults: ['Mod+Digit0', 'Mod+Numpad0'] },
  { id: 'manage.search', group: 'manage', scope: 'manage', defaults: ['Mod+KeyK'] },
];

/** Keys that are not changed: they belong to the input and are shown so that a person knows them. */
export const FIXED_KEYS: readonly { id: string; keys: readonly string[] }[] = [
  { id: 'send', keys: ['Enter'] },
  { id: 'newline', keys: ['Shift+Enter'] },
  { id: 'history', keys: ['ArrowUp', 'ArrowDown'] },
  { id: 'stop', keys: ['Escape'] },
  { id: 'expand', keys: ['Ctrl+KeyO'] },
  { id: 'save', keys: ['Mod+KeyS'] },
  { id: 'dictate', keys: ['Space'] },
  { id: 'suggestion', keys: ['Tab'] },
];

export const HOTKEYS_KEY = 'mercurius.hotkeys';

const MODIFIERS = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'] as const;
const CODE = /^(?:Key[A-Z]|Digit\d|Numpad(?:\d|Add|Subtract|Multiply|Divide|Decimal|Enter)|F(?:[1-9]|1\d|2[0-4])|Arrow(?:Up|Down|Left|Right)|Minus|Equal|Backslash|Slash|Comma|Period|Semicolon|Quote|Backquote|BracketLeft|BracketRight|Space|Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|IntlBackslash)$/;
const ALONE = /^F(?:[1-9]|1\d|2[0-4])$/;

interface Parsed { mods: Set<string>; code: string }

function parse(combo: string): Parsed | null {
  const parts = combo.split('+');
  const code = parts.pop() ?? '';
  if (!CODE.test(code) || parts.some(p => !(MODIFIERS as readonly string[]).includes(p)) || new Set(parts).size !== parts.length) {
    return null;
  }
  return { mods: new Set(parts), code };
}

const WALKS = /^(?:Arrow(?:Up|Down|Left|Right)|Home|End|PageUp|PageDown|Backspace|Delete)$/;
const EDITS = /^Key[ACVXYZ]$/;

/**
 * Why a key may not be given to an action: `typing` — not a key, or a letter alone or with Shift; `editing` — the
 * input needs it (the clipboard, undo, walking and deleting by words); null — it may.
 */
export function refusal(combo: string): 'typing' | 'editing' | null {
  const p = parse(combo);
  if (p === null) {
    return 'typing';
  }
  const main = p.mods.has('Mod') || p.mods.has('Ctrl') || p.mods.has('Meta');
  const alt = p.mods.has('Alt');
  if (!main && !alt) {
    return ALONE.test(p.code) ? null : 'typing';
  }
  if ((WALKS.test(p.code) || (EDITS.test(p.code) && main)) && !(main && alt)) {
    return 'editing';
  }
  return null;
}

/** Whether a key may be given to an action. */
export function usable(combo: string): boolean {
  return refusal(combo) === null;
}

function typed(e: KeyboardEvent): boolean {
  return e.isComposing || e.key === 'Process' || e.getModifierState('AltGraph');
}

/** The key of a key press as it is written; null for a modifier alone, for AltGr and while composing. */
export function comboOf(e: KeyboardEvent): string | null {
  if (typed(e) || !CODE.test(e.code)) {
    return null;
  }
  return [...(e.ctrlKey ? ['Ctrl'] : []), ...(e.altKey ? ['Alt'] : []), ...(e.shiftKey ? ['Shift'] : []), ...(e.metaKey ? ['Meta'] : []), e.code].join('+');
}

function fits(p: Parsed, e: KeyboardEvent): boolean {
  if (p.code !== e.code || e.altKey !== p.mods.has('Alt') || e.shiftKey !== p.mods.has('Shift')) {
    return false;
  }
  if (p.mods.has('Mod')) {
    // Ctrl or the command key, one of them: both at once is another key
    return e.ctrlKey !== e.metaKey;
  }
  return e.ctrlKey === p.mods.has('Ctrl') && e.metaKey === p.mods.has('Meta');
}

/** Whether two keys are pressed the same way on some keyboard: `Mod+K` is both `Ctrl+K` and the command key with K. */
function same(a: string, b: string): boolean {
  const x = parse(a);
  const y = parse(b);
  if (x === null || y === null || x.code !== y.code || x.mods.has('Alt') !== y.mods.has('Alt') || x.mods.has('Shift') !== y.mods.has('Shift')) {
    return false;
  }
  const main = (p: Parsed): string[] => (p.mods.has('Mod') ? ['c', 'm'] : [(p.mods.has('Ctrl') ? 'c' : '') + (p.mods.has('Meta') ? 'm' : '')]);
  return main(x).some(k => main(y).includes(k));
}

const SIGNS: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '−', Equal: '+', Backslash: '\\', Slash: '/', Comma: ',', Period: '.',
  Semicolon: ';', Quote: '\'', Backquote: '`', BracketLeft: '[', BracketRight: ']', Escape: 'Esc', Delete: 'Del', Insert: 'Ins',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
  IntlBackslash: '\\',
};

/** The parts of a key as the keyboard shows them: the modifiers, then the key. */
export function comboParts(combo: string, mac: boolean = isMac()): string[] {
  const p = parse(combo);
  if (p === null) {
    return [];
  }
  const names: Record<string, string> = mac
    ? { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' }
    : { Mod: 'Ctrl', Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' };
  const key = SIGNS[p.code] ?? p.code.replace(/^Key|^Digit/, '').replace(/^Numpad(\d)$/, 'Num $1');
  return [...MODIFIERS.filter(m => p.mods.has(m)).map(m => names[m] ?? m), key];
}

/** A key in one line: `Ctrl+Alt+→`, on a Mac `⌃⌥→`. */
export function comboLabel(combo: string, mac: boolean = isMac()): string {
  return comboParts(combo, mac).join(mac ? '' : '+');
}

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export interface Hotkeys {
  /** the keys of an action now */
  combos(id: HotkeyId): string[];
  /** the action of a key press in a view; null — none, and the key is typing or the browser's */
  match(e: KeyboardEvent, scope?: HotkeyAction['scope']): HotkeyId | null;
  /** gives an action one key, or none; the key is taken from the action of the same view that held it */
  set(id: HotkeyId, combo: string | null): void;
  /** the keys of the start: of one action, or of all */
  reset(id?: HotkeyId): void;
  changed(id?: HotkeyId): boolean;
  /** the action of the same view that holds a key, but for `except` */
  holder(combo: string, except?: HotkeyId): HotkeyId | null;
  /** the first key of an action in one line; '' when it has none */
  label(id: HotkeyId): string;
}

function load(storage: SettingsStorage): Partial<Record<HotkeyId, string[]>> {
  const kept: Partial<Record<HotkeyId, string[]>> = {};
  let raw: unknown;
  try {
    raw = JSON.parse(storage.get(HOTKEYS_KEY) ?? '{}');
  } catch {
    return kept;
  }
  if (raw === null || typeof raw !== 'object') {
    return kept;
  }
  for (const action of HOTKEY_ACTIONS) {
    const value = (raw as Record<string, unknown>)[action.id];
    if (Array.isArray(value) && value.length <= 4 && value.every(c => typeof c === 'string' && usable(c))) {
      kept[action.id] = value as string[];
    }
  }
  return kept;
}

export function createHotkeys(storage: SettingsStorage = defaultStorage()): Hotkeys {
  const own = reactive<{ keys: Partial<Record<HotkeyId, string[]>> }>({ keys: load(storage) });
  const action = (id: HotkeyId): HotkeyAction => HOTKEY_ACTIONS.find(a => a.id === id) as HotkeyAction;
  const combos = (id: HotkeyId): string[] => own.keys[id] ?? [...action(id).defaults];
  const save = (): void => storage.set(HOTKEYS_KEY, JSON.stringify(own.keys));
  const holder = (combo: string, except?: HotkeyId): HotkeyId | null => {
    const scope = except === undefined ? null : action(except).scope;
    return HOTKEY_ACTIONS.find(a => a.id !== except && (scope === null || a.scope === scope) && combos(a.id).some(c => same(c, combo)))?.id ?? null;
  };
  return {
    combos,
    match(e, scope = 'console') {
      if (typed(e)) {
        return null;
      }
      for (const a of HOTKEY_ACTIONS) {
        if (a.scope === scope && combos(a.id).some((c) => {
          const p = parse(c);
          return p !== null && fits(p, e);
        })) {
          return a.id;
        }
      }
      return null;
    },
    set(id, combo) {
      if (combo !== null && !usable(combo)) {
        return;
      }
      if (combo !== null) {
        for (let other = holder(combo, id); other !== null; other = holder(combo, id)) {
          own.keys[other] = combos(other).filter(c => !same(c, combo));
        }
      }
      own.keys[id] = combo === null ? [] : [combo];
      save();
    },
    reset(id) {
      if (id === undefined) {
        own.keys = {};
      } else {
        const keys = { ...own.keys };
        delete keys[id];
        own.keys = keys;
      }
      save();
    },
    changed: id => (id === undefined ? Object.keys(own.keys).length > 0 : own.keys[id] !== undefined),
    holder,
    label(id) {
      const first = combos(id)[0];
      return first === undefined ? '' : comboLabel(first);
    },
  };
}

let shared: Hotkeys | null = null;

/** The keys of this device: one store over the default storage, as the other choices of the device. */
export function useHotkeys(): Hotkeys {
  shared ??= createHotkeys();
  return shared;
}

/** For a test: the keys of the device are read again. */
export function forgetHotkeys(): void {
  shared = null;
}
