// The files open beside a tree: one tab of preview that the next file takes, and the tabs the person kept.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
import { shallowRef, type ShallowRef } from 'vue';

export interface FileTabs {
  readonly panes: Readonly<ShallowRef<readonly string[]>>;
  /** the file on screen; null — the tree */
  readonly active: Readonly<ShallowRef<string | null>>;
  readonly preview: Readonly<ShallowRef<string | null>>;
  /** `stay` — a tab of its own; the file of the preview asked for again is kept */
  open(pane: string, stay: boolean): void;
  keep(pane: string): void;
  close(pane: string): void;
  show(pane: string | null): void;
  /** the tab of a file is of another one from now on: the same file under another name */
  swap(from: string, to: string): void;
}
const MAX_TABS = 30;

export function createFileTabs(): FileTabs {
  const panes = shallowRef<readonly string[]>([]);
  const active = shallowRef<string | null>(null);
  const preview = shallowRef<string | null>(null);
  return {
    panes, active, preview,
    open(pane, stay) {
      if (panes.value.includes(pane)) {
        if (preview.value === pane && (stay || active.value === pane)) {
          preview.value = null;
        }
      } else {
        const last = preview.value;
        panes.value = last !== null && !stay ? panes.value.map(p => (p === last ? pane : p)) : [...panes.value, pane].slice(-MAX_TABS);
        if (!stay) {
          preview.value = pane;
        }
      }
      active.value = pane;
    },
    keep(pane) {
      if (preview.value === pane) {
        preview.value = null;
      }
    },
    close(pane) {
      const at = panes.value.indexOf(pane);
      panes.value = panes.value.filter(p => p !== pane);
      if (preview.value === pane) {
        preview.value = null;
      }
      if (active.value === pane) {
        active.value = panes.value[Math.min(at, panes.value.length - 1)] ?? null;
      }
    },
    show(pane) {
      active.value = pane;
    },
    swap(from, to) {
      panes.value = [...new Set(panes.value.map(p => (p === from ? to : p)))];
      active.value = active.value === from ? to : active.value;
      preview.value = preview.value === from ? to : preview.value;
    },
  };
}
