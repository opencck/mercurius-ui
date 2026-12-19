<script setup lang="ts">
import PickButton from '../kit/PickButton.vue';

/** a line of the list, as PickList shows it */
type Line = { id: string; label: string; icon?: string; detail?: string };

// A choice of a model in the settings, in the manner of the menu of the model of a chat: the choice of the library
// with the agent's choice as its first line; a choice gone from the list stays visible with its mark.
// spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
defineProps<{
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
</script>

<template>
  <PickButton
    :name="name" :label="label" :auto="auto" :auto-detail="autoDetail" :items="items" :value="value" :missing="missing"
    :placeholder="placeholder" @choose="emit('choose', $event)"
  />
</template>
