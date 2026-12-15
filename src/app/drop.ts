// Files dropped anywhere on a chat or a console: the zone lights while files are dragged over it and gives them on
// drop. Only a drag that carries files counts — dockview drags its panes and tabs by the same events, and text dragged
// inside an input is the input's own. Esc cannot cancel a drag of the system, so it puts the light out and swallows
// the drop that follows.
// spec: brief/client-app.md#вид-чат (main repository) — вложения перетаскиванием
// ref: references/hermes-agent/apps/desktop/src/app/chat/hooks/use-file-drop-zone.ts@e96221fa:L33-L148 (useFileDropZone) — счётчик глубины, copy, Esc глотает следующий drop; отступление: без вида «беседа», только файлы
import { ref, type Ref } from 'vue';

/** Whether a drag carries files (from the system), not a pane, a tab or text. */
export const hasFiles = (dt: DataTransfer | null | undefined): boolean => Array.from(dt?.types ?? []).includes('Files');

export interface FileDrop {
  /** files are being dragged over the zone */
  readonly dragging: Ref<boolean>;
  readonly on: {
    dragenter(e: DragEvent): void;
    dragover(e: DragEvent): void;
    dragleave(e: DragEvent): void;
    drop(e: DragEvent): void;
  };
  /** Stops listening for Esc (the zone left the page). */
  stop(): void;
}

export function useFileDrop(o: { enabled: () => boolean; onFiles: (files: File[]) => void }): FileDrop {
  const dragging = ref(false);
  let depth = 0;
  let aborted = false;
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && dragging.value) {
      aborted = true;
      depth = 0;
      dragging.value = false;
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKey, true);
  }
  const ours = (e: DragEvent): boolean => o.enabled() && hasFiles(e.dataTransfer);
  return {
    dragging,
    on: {
      dragenter(e) {
        if (!ours(e)) {
          return;
        }
        e.preventDefault();
        if (depth === 0) {
          aborted = false;
        }
        depth += 1;
        dragging.value = true;
      },
      dragover(e) {
        if (!ours(e)) {
          return;
        }
        e.preventDefault();
        e.dataTransfer!.dropEffect = 'copy';
      },
      dragleave(e) {
        if (!ours(e)) {
          return;
        }
        depth -= 1;
        if (depth <= 0) {
          depth = 0;
          dragging.value = false;
        }
      },
      drop(e) {
        if (!ours(e)) {
          return;
        }
        e.preventDefault();
        const swallowed = aborted;
        aborted = false;
        depth = 0;
        dragging.value = false;
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (!swallowed && files.length > 0) {
          o.onFiles(files);
        }
      },
    },
    stop() {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKey, true);
      }
    },
  };
}
