<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref } from 'vue';
import { useMenu } from '../app/context-menu.js';
import { t } from '../i18n.js';
import '../chat/words.js';

// The action button of an input: the left button does the chosen thing — a live conversation, a voice message, a file,
// a shot of the camera — and the right one (a long press on a touch screen) opens the menu where the person chooses
// what the button does. Only what can be done now is offered; a choice that is gone gives way to the first one.
// spec: brief/client-app.md#кнопка-действия-у-поля-ввода (main repository)
export type InputAction = {
  id: string;
  icon: string;
  label: string;
  /** the attribute the button carries while it does this, for who looks for the button of this action */
  mark: string;
  run: () => void;
};

const props = defineProps<{
  actions: InputAction[];
  /** the action chosen on this device */
  choice: string;
  disabled?: boolean;
  /** a bare mark, as the rest of a console line; without it a button of the chat view */
  plain?: boolean;
}>();
const emit = defineEmits<{ choose: [id: string] }>();

const root = ref<HTMLElement | null>(null);
const current = computed(() => props.actions.find(a => a.id === props.choice) ?? props.actions[0] ?? null);
const title = computed(() => (current.value === null ? '' : props.actions.length > 1 ? `${current.value.label} · ${t('input.action')}` : current.value.label));

useMenu(root, () => (props.actions.length < 2 ? [] : [props.actions.map(a => ({
  label: a.label, icon: a.icon, checked: a.id === current.value?.id, run: () => emit('choose', a.id),
}))]));
</script>

<template>
  <span v-if="current !== null" ref="root" class="inline-flex shrink-0" data-action-button :data-action="current.id">
    <button
      v-if="plain" type="button" class="shrink-0 text-muted hover:text-highlighted disabled:opacity-50" :disabled="disabled"
      :aria-label="current.label" :title="title" v-bind="{ [current.mark]: '' }" @click="current.run()"
    >
      <UIcon :name="current.icon" class="size-4 align-middle" />
    </button>
    <UButton
      v-else color="neutral" variant="ghost" :icon="current.icon" :disabled="disabled"
      :aria-label="current.label" :title="title" v-bind="{ [current.mark]: '' }" @click="current.run()"
    />
  </span>
</template>
