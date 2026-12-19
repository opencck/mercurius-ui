// Text dragged onto a console or a chat goes into its input: a selection of another console, of the feed, of any
// program. The drag of a pane or a tab carries the same type (dockview puts an empty `text/plain` into it) and its text
// cannot be read before the drop, so the two are told apart by where the drag began: an element made draggable is not
// a selection. Files are another zone's (drop.ts). The text is inserted, never sent.
// spec: brief/client-app.md#вид-консоль (main repository) — перетаскивание текста в поле ввода
import { hasFiles } from './drop.js';

/** where the drag that is under way began in this window; null — elsewhere (another window, another program) */
let origin: Element | null = null;
let watching = false;

function watch(): void {
  if (watching || typeof window === 'undefined') {
    return;
  }
  watching = true;
  window.addEventListener('dragstart', (e) => {
    origin = e.target instanceof Element ? e.target : e.target instanceof Node ? e.target.parentElement : null;
  }, true);
  const over = (): void => {
    origin = null;
  };
  window.addEventListener('dragend', over, true);
  window.addEventListener('drop', over);
}

/** Whether a drag carries text to insert: not files, not a pane or a tab (also one of another window of the app). */
export function carriesText(dt: DataTransfer | null | undefined): boolean {
  const types = Array.from(dt?.types ?? []);
  return types.includes('text/plain') && !types.includes('application/x-mercurius-tab') && !hasFiles(dt) && origin?.closest('[draggable="true"]') == null;
}

/**
 * The value of an input with a text put where its caret is (over what is selected), cut to the longest message; the
 * caret after it. An input that never had the caret takes the text at its end.
 */
export function insertText(value: string, text: string, at: { start: number; end: number } | null, max: number): { value: string; caret: number } {
  const start = at === null ? value.length : Math.min(Math.max(0, at.start), value.length);
  const end = at === null ? value.length : Math.min(Math.max(start, at.end), value.length);
  const room = Math.max(0, max - (value.length - (end - start)));
  // whole characters only: a cut never splits a pair of surrogates
  let fit = '';
  for (const ch of text) {
    if (fit.length + ch.length > room) {
      break;
    }
    fit += ch;
  }
  return { value: value.slice(0, start) + fit + value.slice(end), caret: start + fit.length };
}

export interface TextDrop {
  readonly on: { dragover(e: DragEvent): boolean; drop(e: DragEvent): boolean };
}

/**
 * A zone that takes dragged text. `input` — the field of the zone: a drag that began inside it is the field's own
 * (moving words within what is typed) and is left to the browser. The handlers say whether the event was theirs.
 */
export function useTextDrop(o: { enabled: () => boolean; input: () => Element | null; onText: (text: string) => void }): TextDrop {
  watch();
  const ours = (e: DragEvent): boolean => {
    const field = o.input();
    return o.enabled() && carriesText(e.dataTransfer) && !(origin !== null && field !== null && field.contains(origin));
  };
  return {
    on: {
      dragover(e) {
        if (!ours(e)) {
          return false;
        }
        e.preventDefault();
        // a copy: the text stays where it was taken from
        e.dataTransfer!.dropEffect = 'copy';
        return true;
      },
      drop(e) {
        if (!ours(e)) {
          return false;
        }
        e.preventDefault();
        const text = e.dataTransfer?.getData('text/plain') ?? '';
        if (text !== '') {
          o.onText(text);
        }
        return true;
      },
    },
  };
}
