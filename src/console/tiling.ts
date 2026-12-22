import type { DockviewApi } from 'dockview-vue';

/**
 * Measures the tiling again once the browser laid it out: the panels that keep their content lie in overlays over
 * their groups, and an overlay stays at the size before when a layout is built anew (another project), or a group comes
 * or goes next to it.
 */
export function relayout(dock: DockviewApi, alive: () => boolean): void {
  requestAnimationFrame(() => {
    if (alive() && dock.width > 0 && dock.height > 0) {
      dock.layout(dock.width, dock.height, true);
    }
  });
}

/** Every way a group comes or goes — a tab closed, dragged out, taken by another window, a chat deleted. */
export function followGroups(dock: DockviewApi, alive: () => boolean): void {
  dock.onDidAddGroup(() => relayout(dock, alive));
  dock.onDidRemoveGroup(() => relayout(dock, alive));
}
