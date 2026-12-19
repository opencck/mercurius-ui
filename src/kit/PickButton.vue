<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import PickList from '../components/PickList.vue';
import type { PickItem } from '../components/pick.js';

// The library's one way to choose a value from a list: a button with the chosen one (its icon and a dim detail), a
// list with a search by parts of the name under it — as the menus of the console. An optional first line is the
// default ("auto"); a kept value gone from the list stays visible with its mark. The parts carry `data-<name>-…`.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const props = withDefaults(defineProps<{
  name: string;
  items: PickItem[];
  /** '' — nothing or the default */
  value: string;
  placeholder: string;
  label?: string;
  /** the first line, the default; none — there is no default */
  auto?: string | undefined;
  autoDetail?: string | undefined;
  /** what a kept value gone from the list is called */
  missing?: string;
  disabled?: boolean;
  size?: 'xs' | 'sm';
}>(), { label: '', auto: undefined, autoDetail: undefined, missing: '', disabled: false, size: 'sm' });
const emit = defineEmits<{ choose: [value: string] }>();

/** not an id any list uses: the default */
const AUTO = '*';
const open = ref(false);
const lines = computed<PickItem[]>(() => {
  const known = props.value === '' || props.items.some(i => i.id === props.value);
  return [
    ...(props.auto === undefined ? [] : [{ id: AUTO, label: props.auto, icon: 'i-lucide-sparkles', ...(props.autoDetail === undefined ? {} : { detail: props.autoDetail }) }]),
    ...props.items,
    ...(known ? [] : [{ id: props.value, label: props.value, detail: props.missing, icon: 'i-lucide-circle-alert' }]),
  ];
});
const shown = computed<PickItem | null>(() => lines.value.find(i => i.id === (props.value === '' ? AUTO : props.value)) ?? null);
const part = (what: string): Record<string, string> => ({ [`data-${props.name}-${what}`]: '' });

function pick(id: string): void {
  open.value = false;
  emit('choose', id === AUTO ? '' : id);
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1" v-bind="{ ['data-' + name]: '' }">
    <span v-if="label" :id="'m-pick-' + name" class="text-xs text-muted">{{ label }}</span>
    <UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
      <UButton
        :size="size" color="neutral" variant="outline" :icon="shown?.icon" trailing-icon="i-lucide-chevron-down" class="w-full min-w-0"
        :disabled="disabled" :aria-label="label || placeholder" :title="shown === null ? placeholder : shown.label + (shown.detail ? ' — ' + shown.detail : '')" v-bind="part('button')"
      >
        <span class="min-w-0 flex-1 truncate text-start" :class="shown === null ? 'text-dimmed' : ''">{{ shown?.label ?? placeholder }}</span>
        <span v-if="shown?.detail" class="shrink-0 text-dimmed">{{ shown.detail }}</span>
      </UButton>
      <template #content>
        <PickList :name="name" :sections="[{ items: lines }]" :current="value === '' ? (auto === undefined ? null : AUTO) : value" :placeholder="placeholder" @pick="pick" />
      </template>
    </UPopover>
  </div>
</template>
