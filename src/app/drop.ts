// Files dropped anywhere on a chat or a console: the zone lights while files are dragged over it and gives them on
// drop. Only a drag that carries files counts — dockview drags its panes and tabs by the same events, and text dragged
// inside an input is the input's own. Esc cannot cancel a drag of the system, so it puts the light out and swallows
// the drop that follows.
// spec: brief/client-app.md#вид-чат (main repository) — вложения перетаскиванием
// ref: references/hermes-agent/apps/desktop/src/app/chat/hooks/use-file-drop-zone.ts@e96221fa:L33-L148 (useFileDropZone) — счётчик глубины, copy, Esc глотает следующий drop; отступление: без вида «беседа», только файлы
import { ref, type Ref } from 'vue';

/** Whether a drag carries files (from the system), not a pane, a tab or text. */
export const hasFiles = (dt: DataTransfer | null | undefined): boolean => Array.from(dt?.types ?? []).includes('Files');

// A picture of a chat dragged with the mouse comes as a file too: it may go to another chat or console, and is nothing
// to the chat it lies in. Which picture is dragged is remembered where the drag began in this window.
// spec: brief/client-app.md#перенос-картинки-в-другой-чат (main repository)
let picture: { chat: string; name: string } | null = null;
let watching = false;

function watch(): void {
  if (watching || typeof window === 'undefined') {
    return;
  }
  watching = true;
  window.addEventListener('dragstart', (e) => {
    const img = e.target instanceof HTMLImageElement ? e.target : null;
    const holder = img?.closest<HTMLElement>('[data-chat-pane], [data-console]');
    picture = img === null || holder == null ? null : { chat: holder.dataset.chatPane ?? holder.dataset.console ?? '', name: img.alt };
  }, true);
  const over = (): void => {
    picture = null;
  };
  window.addEventListener('dragend', over, true);
  window.addEventListener('drop', over);
  // a drag whose picture left the page ends without `dragend`; the pointer moves only when there is no drag
  window.addEventListener('pointermove', over, { capture: true, passive: true });
}

/** Whether a drag brings files this chat may take: from the system, or a picture of another chat. */
export const bringsFiles = (dt: DataTransfer | null | undefined, chat: string | null): boolean => hasFiles(dt) && (picture === null || picture.chat !== chat);

/** The files of a drop; a picture of a chat gets its own name back (the browser names it by its address). */
export function filesOf(dt: DataTransfer | null | undefined): File[] {
  const files = Array.from(dt?.files ?? []);
  const name = picture?.name ?? '';
  return name === '' ? files : files.slice(0, 1).map(f => new File([f], name, { type: f.type }));
}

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

export function useFileDrop(o: { enabled: () => boolean; /** the chat of the zone */ chat?: () => string; onFiles: (files: File[]) => void }): FileDrop {
  watch();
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
  const ours = (e: DragEvent): boolean => o.enabled() && bringsFiles(e.dataTransfer, o.chat?.() ?? null);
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
        const files = filesOf(e.dataTransfer);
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
