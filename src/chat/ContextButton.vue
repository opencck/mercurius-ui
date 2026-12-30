<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { t } from '../i18n.js';
import type { ChatContextItem } from '../protocol/index.js';
import ContextList from './ContextList.vue';
import { contextIcon } from './context-icon.js';
import './words.js';

// The one look of a choice of context: the mark of the context in use, its name beside the mark only when it is not
// the expected one, and the list of contexts with a search under it. The conversation of a console and the panel of
// jobs both choose with it; what a choice does is theirs. What the slot holds is pressed as well.
// spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository)
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = defineProps<{ now: Pick<ChatContextItem, 'id' | 'kind' | 'title'>; expected: string; items: ChatContextItem[]; current: string | null; name?: string; /** what the button chooses; the context of the conversation by default */ label?: string }>();
const what = (): string => props.label ?? t('context.choose');
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ pick: [id: string] }>();
</script>

<template>
  <UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <button
      type="button" class="inline-flex min-w-0 items-center gap-1 hover:text-default" :class="[now.id === expected ? '' : 'text-default', $slots.default ? 'max-w-full' : 'max-w-40']"
      :title="what() + ': ' + now.title" :aria-label="what() + ': ' + now.title" :data-context-select="name ?? ''"
    >
      <UIcon :name="contextIcon(now.kind)" class="shrink-0" /><span v-if="now.id !== expected" class="truncate">{{ now.title }}</span>
      <slot />
    </button>
    <template #content>
      <ContextList :items="items" :current="current" @pick="emit('pick', $event)" />
    </template>
  </UPopover>
</template>
