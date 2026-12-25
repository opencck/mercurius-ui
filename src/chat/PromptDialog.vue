<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed, ref, watch } from 'vue';
import { t } from '../i18n.js';
import './words.js';

// One line of text to give or to change (the title of a chat, the name of a new project).
const props = defineProps<{ open: boolean; title: string; value: string; max: number; action?: string; label?: string; /** why it was not taken: the dialog stays */ error?: string; busy?: boolean }>();
const emit = defineEmits<{ submit: [value: string]; cancel: [] }>();

const text = ref(props.value);
watch(() => props.open, (open) => {
  if (open) {
    text.value = props.value;
  }
});
const valid = computed(() => text.value.trim() !== '' && [...text.value.trim()].length <= props.max && text.value.trim() !== props.value);

function submit(): void {
  if (valid.value && props.busy !== true) {
    emit('submit', text.value.trim());
  }
}
</script>

<template>
  <UModal :open="open" :title="title" @update:open="(v: boolean) => { if (!v) emit('cancel'); }">
    <template #body>
      <form @submit.prevent="submit">
        <UInput v-model="text" :maxlength="max" class="w-full" autofocus :placeholder="label ?? ''" :aria-label="label ?? title" data-prompt-input />
        <p v-if="error" class="mt-2 text-sm text-error" role="alert" data-prompt-error>{{ error }}</p>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="emit('cancel')">{{ t('cancel') }}</UButton>
        <UButton :disabled="!valid" :loading="busy === true" data-prompt-ok @click="submit">{{ action ?? t('save') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
