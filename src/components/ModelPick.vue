<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import PickList from './PickList.vue';

/** a line of the list, as PickList shows it */
type Line = { id: string; label: string; icon?: string; detail?: string };

// A choice of a model in the settings, in the manner of the menu of the model of a chat: a button with the chosen one,
// under it a list with a search by parts of the name; the first line is the agent's choice. A choice gone from the list
// stays visible with its mark, so the person sees what the device keeps.
// spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
const props = defineProps<{
  /** the attribute the parts carry for tests and styles: `data-<name>` */
  name: string;
  label: string;
  /** the line of the agent's choice */
  auto: string;
  /** what the agent's choice takes now, shown beside it; none — not known */
  autoDetail?: string | undefined;
  items: Line[];
  /** '' — the agent's choice */
  value: string;
  /** what a kept choice gone from the list is called */
  missing: string;
  placeholder: string;
}>();
const emit = defineEmits<{ choose: [value: string] }>();

/** not a model reference (MODEL_REF takes no '*'): the agent's choice */
const AUTO = '*';
const open = ref(false);
const lines = computed<Line[]>(() => {
  const known = props.value === '' || props.items.some(i => i.id === props.value);
  return [
    { id: AUTO, label: props.auto, icon: 'i-lucide-sparkles', ...(props.autoDetail === undefined ? {} : { detail: props.autoDetail }) },
    ...props.items,
    ...(known ? [] : [{ id: props.value, label: props.value, detail: props.missing, icon: 'i-lucide-circle-alert' }]),
  ];
});
const shown = computed(() => lines.value.find(i => i.id === (props.value === '' ? AUTO : props.value)) ?? lines.value[0]!);

function pick(id: string): void {
  open.value = false;
  emit('choose', id === AUTO ? '' : id);
}
</script>

<template>
  <div class="flex flex-col gap-1" v-bind="{ ['data-' + name]: '' }">
    <span :id="'m-settings-' + name" class="text-xs text-muted">{{ label }}</span>
    <UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
      <UButton
        size="sm" color="neutral" variant="outline" :icon="shown.icon" trailing-icon="i-lucide-chevron-down" class="w-full min-w-0"
        :aria-labelledby="'m-settings-' + name" :title="shown.label + (shown.detail ? ' — ' + shown.detail : '')" v-bind="{ ['data-' + name + '-button']: '' }"
      >
        <span class="min-w-0 flex-1 truncate text-start">{{ shown.label }}</span>
        <span v-if="shown.detail" class="shrink-0 text-dimmed">{{ shown.detail }}</span>
      </UButton>
      <template #content>
        <PickList :name="name" :sections="[{ items: lines }]" :current="value === '' ? AUTO : value" :placeholder="placeholder" @pick="pick" />
      </template>
    </UPopover>
  </div>
</template>
