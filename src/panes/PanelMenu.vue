<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { ref } from 'vue';
import { t } from '../i18n.js';
import { PANEL_ICON, PANEL_TITLE, type PaneKind } from './panes.js';
import '../daemons/words.js';

// The panels a console view offers, in one menu instead of a button each: jobs, daemons, subagents, machines, browser
// tabs, skills, MCP. A kind open in this project is marked; picking it brings the open panel forward.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — меню «Панели»
defineProps<{ kinds: readonly PaneKind[]; opened: ReadonlySet<PaneKind> }>();
const emit = defineEmits<{ pick: [kind: PaneKind] }>();

const open = ref(false);
function pick(kind: PaneKind): void {
  open.value = false;
  emit('pick', kind);
}
</script>

<template>
  <UPopover v-if="kinds.length > 0" v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-panels-top-left" trailing-icon="i-lucide-chevron-down" data-console-panels>{{ t('panes.menu') }}</UButton>
    <template #content>
      <ul class="flex min-w-44 flex-col p-1" role="menu">
        <li v-for="k in kinds" :key="k">
          <button
            type="button" role="menuitem" class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-elevated"
            :data-console-panel="k" @click="pick(k)"
          >
            <UIcon :name="PANEL_ICON[k]" class="shrink-0 text-muted" />
            <span class="flex-1 truncate">{{ t(PANEL_TITLE[k]) }}</span>
            <span v-if="opened.has(k)" class="size-1.5 shrink-0 rounded-full bg-primary" :title="t('panes.isOpen')" :data-console-panel-open="k" />
          </button>
        </li>
      </ul>
    </template>
  </UPopover>
</template>
