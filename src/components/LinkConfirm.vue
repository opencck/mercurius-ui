<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed } from 'vue';
import type { LinkConfirmState } from '../carrier.js';
import { t } from '../i18n.js';

// The question before leaving the app for an address of an answer: the host in large type (the text of the link may
// name another site), the whole address below it, and the carrier's own question (a new tab, the system browser).
// spec: brief/client-app.md#рендер-ответа-и-быстродействие (main repository) — переход по ссылке ответа
const props = defineProps<{ links: LinkConfirmState; question?: string }>();

const open = computed({
  get: () => props.links.request.value !== null,
  set: (v: boolean) => {
    if (!v) {
      props.links.cancel();
    }
  },
});
</script>

<template>
  <UModal v-model:open="open" :title="t('link.title')" :description="question ?? t('link.question')">
    <template #body>
      <div v-if="links.request.value !== null" data-link-confirm class="space-y-2">
        <p class="text-lg font-semibold break-all">{{ links.request.value.host }}</p>
        <p class="font-mono text-sm text-muted break-all">{{ links.request.value.url }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" data-link-cancel @click="links.cancel()">{{ t('link.cancel') }}</UButton>
        <UButton color="primary" data-link-open @click="links.confirm()">{{ t('link.open') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
