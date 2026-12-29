<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { ref } from 'vue';
import { MARK_ICONS, type ChatMark } from '../app/sidebar.js';
import '../chat/words.js';
import { useMenu, type MenuSections } from '../app/context-menu.js';
import InlineTitle from '../components/InlineTitle.vue';
import FileIcon from '../files/FileIcon.vue';
import '../files/words.js';
import { t } from '../i18n.js';
import './words.js';

// The tab of a console in the tiling: the title of its chat, which a double click edits in place, and the close of the
// pane (the chat stays). The title comes from the list of chats, so a chat renamed elsewhere — in the chat view, on
// another device — shows its new title here too.
// spec: brief/client-app.md#вид-консоль (main repository) — переименование консоли на вкладке
const props = defineProps<{ title: string; canRename: boolean; /** the chat has messages not read yet */ unread?: boolean; /** what the chat is bound to: the private chat, a place of a messenger, a shared chat */ mark?: ChatMark | null; /** what the console view adds to the menu: share, leave, archive, delete */ menu?: () => MenuSections; /** the path of a file, for its icon */ file?: string | null; /** the next file takes this tab */ preview?: boolean; /** a text that is not saved */ unsaved?: boolean }>();
const emit = defineEmits<{ rename: [title: string]; close: []; keep: [] }>();

/** the longest title the server keeps */
const MAX_TITLE = 120;
const editing = ref(false);

function save(title: string): void {
  editing.value = false;
  emit('rename', title);
}

const root = ref<HTMLElement | null>(null);
// the right button on the tab: rename, close the pane, and what the console view adds about the chat
useMenu(root, () => [[
  ...(props.canRename ? [{ label: t('action.rename'), icon: 'i-lucide-pencil', run: () => { editing.value = true; } }] : []),
  { label: t('console.closePane'), icon: 'i-lucide-x', run: () => emit('close') },
], ...(props.menu?.() ?? [])]);

defineExpose({ edit: () => {
  editing.value = props.canRename;
} });
</script>

<template>
  <div ref="root" class="flex h-full min-w-0 items-center gap-1 px-2 text-xs" data-console-tab>
    <UIcon v-if="!editing && mark != null" :name="MARK_ICONS[mark]" class="shrink-0 text-muted" :aria-label="t('kind.' + mark)" :data-console-tab-mark="mark" />
    <FileIcon v-if="file != null" :path="file" />
    <span v-if="unread" class="size-1.5 shrink-0 rounded-full bg-primary" :title="t('unread')" data-tab-unread />
    <InlineTitle v-if="editing" :value="title" :max="MAX_TITLE" @save="save" @cancel="editing = false" />
    <span v-else class="truncate" :class="{ italic: preview }" :title="canRename ? t('console.renameHint') : file ?? title" data-console-tab-title @dblclick.stop="editing = canRename; emit('keep')">{{ title }}</span>
    <span v-if="unsaved" class="shrink-0 text-warning" role="img" :title="t('files.unsaved')" :aria-label="t('files.unsaved')" data-tab-unsaved>●</span>
    <button
      v-if="!editing"
      type="button"
      class="shrink-0 rounded px-0.5 text-dimmed hover:text-default"
      :aria-label="t('console.closePane')"
      :title="t('console.closePane')"
      data-console-tab-close
      @pointerdown.stop
      @mousedown.stop
      @click.stop="emit('close')"
    >
      ×
    </button>
  </div>
</template>
