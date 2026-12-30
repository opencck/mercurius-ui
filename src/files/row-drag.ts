// The row of a tree that is being dragged in this window: a tree takes only what its own window drags, never what the
// data of a drag says, for that may come from any page or program.
// spec: brief/client-app.md#правка-файлов (main repository)
import { shallowRef } from 'vue';
import { parentOf } from './tree.js';

export type RowDrag = { source: string; path: string };
/** the type a row is known by; it carries nothing */
export const ROW_TYPE = 'application/x-mercurius-row';
export const rowDrag = shallowRef<RowDrag | null>(null);

export function startRowDrag(e: DragEvent, row: RowDrag): void {
  rowDrag.value = row;
  e.dataTransfer?.setData(ROW_TYPE, '');
  window.addEventListener('dragend', () => (rowDrag.value = null), { once: true, capture: true });
}

/** Whether the dragged row may go into a folder of a source: not where it lies already, and no folder into itself. */
export function mayGoInto(source: string | null, folder: string): boolean {
  const d = rowDrag.value;
  return d !== null && d.source === source && folder !== parentOf(d.path) && folder !== d.path && !folder.startsWith(d.path + '/');
}

/** Whether a drag is over a tree that has its own use for it. */
export const overTree = (target: EventTarget | null): boolean => rowDrag.value !== null && target instanceof Element && target.closest('[data-file-tree]') !== null;
