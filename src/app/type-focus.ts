// Typing without clicking the input first: a printable key or a paste that lands on no field goes into the input that
// is active now — the console the person clicked or moved to, the open chat — and the input takes the focus, so the
// person types on. Fields, open dialogs and menus keep their keys; space and Enter on a focused button stay the button's.
// spec: brief/client-app.md#вид-консоль (main repository) — ввод без щелчка по полю
// ref: references/hermes-agent/apps/desktop/src/lib/keybinds/composer-focus-keys.ts@e96221fa:L150-L189 (typeToFocusChar, composerFocusKeysAllowed) — печатная клавиша без модификаторов и вне IME, уступает полям, слоям поверх и кнопкам
// ref: references/hermes-agent/apps/desktop/src/app/chat/composer/paste-to-focus.ts@e96221fa:L26-L60 (routeClipboardToComposer) — вставка без фокуса уходит в ввод; отступление: только текст, файлы — дело самого ввода

/**
 * An input that can take typed text when the focus is not in a field. `live` gives a way to put the words of one
 * dictation after what is in the draft of the chat the input shows now, even after it moved to another chat: each call
 * replaces the words of the call before, so a text that grows while the person speaks is written as it grows.
 */
export type TypeTarget = { insert(text: string): void; focus(): void; live?: () => (said: string) => void };

/**
 * A writer of the words of one dictation into a draft: they stand after what is there, with one space between, and a
 * later call replaces them. What the person typed meanwhile is kept: words that are no longer at the end are left
 * where they are, and the new ones go after everything.
 * spec: brief/client-app.md#потоковая-диктовка (main repository) — текст растёт в поле ввода
 */
export function liveText(read: () => string, write: (value: string) => void): (said: string) => void {
  let mine = '';
  return (said) => {
    const now = read();
    const base = mine !== '' && now.endsWith(mine) ? now.slice(0, now.length - mine.length) : now;
    mine = said === '' ? '' : (base === '' || /\s$/.test(base) ? '' : ' ') + said;
    write(base + mine);
  };
}

const ACTIVATES = 'button, a[href], summary, select, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"]';
const LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-context-menu]';

let active: TypeTarget | null = null;

/** The input is the one typing goes to now; the function given back lets it go (when it is still the active one). */
export function activateInput(target: TypeTarget): () => void {
  active = target;
  return () => {
    if (active === target) {
      active = null;
    }
  };
}

/** The input typing goes to now; null — none. */
export const activeInput = (): TypeTarget | null => active;

/** The character a key types, or null: a chord, a key with a name, a key of an input method. */
export function typedChar(e: KeyboardEvent): string | null {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) {
    return null;
  }
  return [...e.key].length === 1 ? e.key : null;
}

const isField = (el: Element | null): boolean =>
  el !== null && (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null);

/** Whether a key or a paste on this target may go to the active input. */
export function mayType(e: Event, doc: Document = document): boolean {
  const target = e.target instanceof Element ? e.target : null;
  if (isField(target) || doc.querySelector(LAYERS) !== null) {
    return false;
  }
  const k = e instanceof KeyboardEvent ? e.key : '';
  const onControl = target !== null && target.closest(ACTIVATES) !== null;
  return !((k === ' ' || k === 'Enter') && onControl);
}

/** The listener of keys of the window. */
export function onWindowKey(e: KeyboardEvent): void {
  const ch = typedChar(e);
  if (ch === null || active === null || !mayType(e)) {
    return;
  }
  e.preventDefault();
  active.focus();
  active.insert(ch);
}

/** The listener of pastes of the window: text only; files stay with the input that has the focus. */
export function onWindowPaste(e: ClipboardEvent): void {
  if (active === null || e.defaultPrevented || !mayType(e)) {
    return;
  }
  const text = e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
  if (text === '') {
    return;
  }
  e.preventDefault();
  active.focus();
  active.insert(text);
}
