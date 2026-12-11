<script setup lang="ts">
import { computed, ref } from 'vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import type { Images } from '../app/images.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';

// A voice or audio file of a message: a play button that loads the sound only when asked (a voice can be megabytes;
// the feed does not fetch them all), the player from a blob: address the page made itself, and the words the agent
// recognized under it.
// spec: brief/client-app.md#голос-в-клиентском-приложении (main repository)
const props = defineProps<{ chat: string; file: FileRef; images: Images }>();

const asked = ref(false);
const url = computed(() => {
  // read the version: a view that asked draws again when the sound came
  void props.images.version.value;
  return asked.value && props.file.file !== null ? props.images.url(props.chat, props.file.file) : null;
});
const failed = computed(() => {
  void props.images.version.value;
  return asked.value && props.file.file !== null && props.images.failed(props.chat, props.file.file);
});
const length = computed(() => {
  const d = props.file.duration ?? null;
  return d === null ? '' : `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`;
});
</script>

<template>
  <div class="flex flex-col gap-1" data-voice>
    <div class="flex items-center gap-2">
      <audio v-if="url !== null" :src="url" controls autoplay preload="auto" class="h-9 max-w-full" />
      <UButton
        v-else size="xs" color="neutral" variant="soft" :icon="failed ? 'i-lucide-volume-x' : 'i-lucide-play'" :loading="asked && !failed"
        :disabled="file.file === null || failed" :aria-label="t('voice.play')" data-voice-play @click="asked = true"
      >
        {{ file.kind === 'voice' ? t('voice.message') : file.name }}
      </UButton>
      <span v-if="length !== '' && url === null" class="text-xs text-muted">{{ length }}</span>
    </div>
    <p v-if="file.transcript" class="flex gap-1 text-xs text-muted italic" data-transcript>
      <UIcon name="i-lucide-mic" class="mt-0.5 shrink-0" /><span class="whitespace-pre-wrap break-words">{{ file.transcript }}</span>
    </p>
  </div>
</template>
