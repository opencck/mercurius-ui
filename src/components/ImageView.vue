<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { t } from '../i18n.js';
import '../chat/words.js';

// A picture of a chat as large as the window lets; a press on it or Esc closes it, a button saves it.
const props = defineProps<{ url: string | null; name: string; canSave?: boolean }>();
const emit = defineEmits<{ close: []; save: [] }>();
function setOpen(open: boolean): void {
  if (!open && props.url !== null) {
    emit('close');
  }
}
</script>

<template>
  <UModal :open="url !== null" :title="name" fullscreen @update:open="setOpen">
    <template v-if="canSave" #actions>
      <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-download" class="me-8" data-image-save @click="emit('save')">{{ t('download') }}</UButton>
    </template>
    <template #body>
      <button type="button" class="flex size-full min-h-0 cursor-zoom-out items-center justify-center" data-image-view @click="emit('close')">
        <img v-if="url !== null" :src="url" :alt="name" draggable="false" class="max-h-full max-w-full object-contain">
      </button>
    </template>
  </UModal>
</template>
