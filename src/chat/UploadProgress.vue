<script setup lang="ts">
import { computed } from 'vue';
import type { Uploading } from '../app/session.js';
import { t } from '../i18n.js';
import { fill } from './words.js';

// The files of a message on their way: which one goes, how much of all is sent, and a way to stop. The last of a hundred
// is the agent's: it is 100% when the agent took the whole.
// spec: brief/client-app.md#большие-файлы-чатов (main repository)
const props = defineProps<{ uploading: Uploading }>();
const emit = defineEmits<{ cancel: [] }>();
const percent = computed(() => (props.uploading.total === 0 ? 0 : Math.min(99, Math.floor(props.uploading.sent / props.uploading.total * 100))));
const words = computed(() => fill('uploading', { name: props.uploading.name, percent: percent.value }));
</script>

<template>
  <div class="flex min-w-0 items-center gap-2 text-xs text-muted" data-uploading>
    <div class="min-w-0 flex-1">
      <p class="truncate">{{ words }}</p>
      <div class="mt-0.5 h-1 overflow-hidden rounded bg-accented" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100" :aria-label="words">
        <div class="h-full bg-primary transition-[width]" :style="{ width: percent + '%' }" />
      </div>
    </div>
    <button type="button" class="shrink-0 px-1 text-dimmed hover:text-default" :aria-label="t('cancelUpload')" :title="t('cancelUpload')" data-upload-cancel @click="emit('cancel')">×</button>
  </div>
</template>
