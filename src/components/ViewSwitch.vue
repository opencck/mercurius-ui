<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UFieldGroup from '@nuxt/ui/components/FieldGroup.vue';
import { t } from '../i18n.js';
import type { ViewKind } from '../settings/index.js';

// The switch in the header between the chat view and the console view of the same chats.
// spec: brief/client-app.md#вид-чат-и-вид-консоль — переключатель в шапке
defineProps<{ modelValue: ViewKind }>();
const emit = defineEmits<{ 'update:modelValue': [view: ViewKind] }>();

const kinds: { view: ViewKind; icon: string }[] = [
  { view: 'chat', icon: 'i-lucide-message-square' },
  { view: 'console', icon: 'i-lucide-square-terminal' },
];
</script>

<template>
  <UFieldGroup role="group" :aria-label="t('view.switch')">
    <UButton
      v-for="k in kinds" :key="k.view" size="sm" color="neutral"
      :variant="modelValue === k.view ? 'soft' : 'ghost'" :icon="k.icon"
      :aria-pressed="modelValue === k.view" :aria-label="t('view.' + k.view)" :data-view="k.view"
      @click="emit('update:modelValue', k.view)"
    >
      <span class="hidden sm:inline">{{ t('view.' + k.view) }}</span>
    </UButton>
  </UFieldGroup>
</template>
