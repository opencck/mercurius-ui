<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { t } from '../i18n.js';
import './words.js';

// A question before an action that cannot be undone (delete a chat, leave it): the app's own dialog, translated,
// never the browser's confirm.
const props = defineProps<{ open: boolean; title: string; text: string; action: string; danger?: boolean; /** why it was not done: the dialog stays */ error?: string; busy?: boolean }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
/** more of the question than its words: where something goes */
const slots = defineSlots<{ default?: () => unknown }>();

function setOpen(v: boolean): void {
  if (!v && props.open) {
    emit('cancel');
  }
}
</script>

<template>
  <UModal :open="open" :title="title" :description="text" @update:open="setOpen">
    <template v-if="error || slots.default" #body>
      <slot />
      <p v-if="error" class="whitespace-pre-wrap break-words text-sm text-error" role="alert" data-confirm-error>{{ error }}</p>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" data-confirm-cancel @click="emit('cancel')">{{ t('cancel') }}</UButton>
        <UButton :color="danger ? 'error' : 'primary'" :loading="busy === true" data-confirm-ok @click="emit('confirm')">{{ action }}</UButton>
      </div>
    </template>
  </UModal>
</template>
