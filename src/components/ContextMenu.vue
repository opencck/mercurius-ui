<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { menuFor, type MenuItem, type MenuSections } from '../app/context-menu.js';
import { copyText } from '../app/copy.js';
import { useCarrierEdit } from '../carrier.js';

// The menu of the right button for the whole window: one listener, the place under the pointer resolved once, the menu
// drawn by the app where it has something to offer. In a field of the web page the browser keeps its own menu (paste and
// the spelling work there); on the desktop the field gets ours, with the commands of the main process and the
// misspelled word it reports right after the menu opens. Nothing of the page is read when a command runs: the place and
// the selection are taken at the click.
// spec: brief/client-app.md#вид-чат (main repository) — меню правой кнопки
// ref: references/hermes-agent/apps/desktop/src/app/context-menu/app-context-menu.tsx@e96221fa:L671-L790 (AppContextMenu) — один слушатель окна в фазе capture, жест в Electron не отменяется, подсказки правописания дописываются после открытия
const props = defineProps<{ openLink?: ((url: string) => void) | undefined }>();

type Open = { x: number; y: number; sections: MenuSections; target: Element; field: HTMLElement | null };

const edit = useCarrierEdit();
const open = ref<Open | null>(null);
const box = ref<HTMLElement | null>(null);
let stopSpelling: (() => void) | null = null;
/** what had the focus before the menu took it */
let back: Element | null = null;

const env = () => ({
  edit,
  openLink: props.openLink ?? null,
  copyText: (text: string) => {
    void copyText(text);
  },
});

function close(): void {
  open.value = null;
}

function onContextMenu(e: MouseEvent): void {
  const target = e.target instanceof Element ? e.target : null;
  const sections = menuFor(target, window.getSelection(), env());
  if (sections.length === 0) {
    close();
    return;
  }
  // the web page has a menu of its own to cancel; on the desktop the gesture must reach the main process (the point
  // of a picture, the spelling), and the window draws no menu of its own
  if (edit === null) {
    e.preventDefault();
  }
  back = document.activeElement;
  const field = target?.closest<HTMLElement>('input, textarea, [contenteditable]') ?? null;
  open.value = { x: e.clientX, y: e.clientY, sections, target: target!, field };
  void nextTick(place);
}

/** Keeps the menu inside the window and gives the keyboard its first item. */
function place(): void {
  const el = box.value;
  const o = open.value;
  if (el === null || o === null) {
    return;
  }
  const r = el.getBoundingClientRect();
  o.x = Math.max(4, Math.min(o.x, window.innerWidth - r.width - 4));
  o.y = Math.max(4, Math.min(o.y, window.innerHeight - r.height - 4));
  el.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
}

function run(item: MenuItem): void {
  const o = open.value;
  close();
  // the command of the main process acts on the focused field: give it the focus back first
  o?.field?.focus({ preventScroll: true });
  item.run();
}

function onKey(e: KeyboardEvent): void {
  if (open.value === null) {
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
    if (back instanceof HTMLElement) {
      back.focus({ preventScroll: true });
    }
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
    return;
  }
  e.preventDefault();
  const items = [...(box.value?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
}

function onPointer(e: PointerEvent): void {
  if (open.value !== null && !(e.target instanceof Node && box.value?.contains(e.target) === true)) {
    close();
  }
}

onMounted(() => {
  window.addEventListener('contextmenu', onContextMenu, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
  // the misspelled word comes from the main process just after the menu opened on a field
  stopSpelling = edit?.onSpelling((s) => {
    const o = open.value;
    if (o !== null && o.field !== null) {
      open.value = { ...o, sections: menuFor(o.target, null, env(), s) };
    }
  }) ?? null;
});
onUnmounted(() => {
  window.removeEventListener('contextmenu', onContextMenu, true);
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('pointerdown', onPointer, true);
  window.removeEventListener('resize', close);
  window.removeEventListener('blur', close);
  stopSpelling?.();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open !== null"
      ref="box"
      role="menu"
      class="fixed z-50 min-w-44 overflow-hidden rounded-md border border-default bg-default py-1 text-sm shadow-lg"
      :style="{ left: open.x + 'px', top: open.y + 'px' }"
      data-context-menu
      @contextmenu.prevent
    >
      <template v-for="(section, s) in open.sections" :key="s">
        <div v-if="s > 0" class="my-1 border-t border-default" role="separator" />
        <button
          v-for="(item, i) in section"
          :key="i"
          type="button"
          role="menuitem"
          class="flex w-full items-center gap-2 px-3 py-1 text-start hover:bg-elevated focus:bg-elevated focus:outline-none disabled:opacity-50"
          :class="item.danger ? 'text-error' : ''"
          :disabled="item.disabled"
          data-context-item
          @mousedown.prevent
          @click="run(item)"
        >
          <UIcon v-if="item.icon" :name="item.icon" class="shrink-0" />
          <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
          <UIcon v-if="item.checked" name="i-lucide-check" class="shrink-0 text-primary" data-context-checked />
        </button>
      </template>
    </div>
  </Teleport>
</template>
