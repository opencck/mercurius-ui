// Several chats chosen in the list at once, as in a file manager: Ctrl (Cmd on macOS) adds or removes one, Shift takes
// the range from the last chosen row in the order on screen, Ctrl+Shift adds that range, a plain click drops the choice.
// Pure: the list only draws it.
// spec: brief/client-app.md#чаты-клиентского-приложения — выбор нескольких чатов
// ref: references/hermes-agent/apps/desktop/src/app/chat/sidebar/session-row-gesture.ts@e96221fa:L16-L50 (resolveSessionRowClick) — жест по модификаторам чистой функцией, сочетание проверяется раньше одиночного; отступление: смысл жестов — выбор, как в проводнике

export type Selection = { readonly ids: readonly string[]; readonly anchor: string | null };

export const NO_SELECTION: Selection = Object.freeze({ ids: Object.freeze([]), anchor: null });

export type Modifiers = { ctrl: boolean; meta: boolean; shift: boolean };

/** The choice after a click on `id`; `order` — the rows as they are on screen now. */
export function select(s: Selection, order: readonly string[], id: string, m: Modifiers): Selection {
  const add = m.ctrl || m.meta;
  if (m.shift) {
    const from = s.anchor === null ? -1 : order.indexOf(s.anchor);
    const to = order.indexOf(id);
    if (from < 0 || to < 0) {
      return { ids: add ? union(s.ids, [id], order) : [id], anchor: id };
    }
    const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    return { ids: add ? union(s.ids, range, order) : range, anchor: s.anchor };
  }
  if (add) {
    const ids = s.ids.includes(id) ? s.ids.filter(x => x !== id) : union(s.ids, [id], order);
    return { ids, anchor: id };
  }
  return NO_SELECTION;
}

/** Both sets, in the order of the list. */
function union(a: readonly string[], b: readonly string[], order: readonly string[]): string[] {
  const all = new Set([...a, ...b]);
  return [...order.filter(x => all.has(x)), ...[...all].filter(x => !order.includes(x))];
}
