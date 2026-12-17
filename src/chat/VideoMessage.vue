<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref } from 'vue';
import { MAX_VIDEO, type Images } from '../app/images.js';
import { factsOf } from '../app/parts.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import '../console/words.js';
import '../viewer/words.js';

// A video of a message: a tile with a play button that loads it only when asked (a video is megabytes), then the
// player of the browser — pause, seek, sound, the whole screen — from a blob: address the page made itself. One the
// page cannot play says so and is still saved and opened as any file.
// spec: brief/client-app.md#видео-в-чате (main repository)
const props = defineProps<{ chat: string; file: FileRef; images: Images; download: ((chat: string, file: FileRef) => void) | null }>();
/** the video opens in the viewer panel */
const emit = defineEmits<{ view: [file: FileRef] }>();

const asked = ref(false);
/** the bytes came, but the browser has no decoder for them */
const broken = ref(false);
const url = computed(() => {
  void props.images.version.value;
  return asked.value && !broken.value && props.file.file !== null ? props.images.url(props.chat, props.file.file) : null;
});
const failed = computed(() => {
  void props.images.version.value;
  return broken.value || props.file.file === null || props.file.size > MAX_VIDEO || (asked.value && props.file.file !== null && props.images.failed(props.chat, props.file.file));
});
const why = computed(() => (props.file.file === null ? 'chat.videoNotKept' : props.file.size > MAX_VIDEO ? 'chat.videoTooBig' : 'chat.noVideo'));
const facts = computed(() => factsOf(props.file, t('console.units')).join(' · '));
</script>

<template>
  <div class="flex w-[min(28rem,100%)] flex-col gap-1" data-video>
    <video v-if="url !== null && !failed" :src="url" controls autoplay playsinline class="max-h-[60vh] w-full rounded bg-black" data-video-player @error="broken = true" />
    <button
      v-else type="button" class="flex aspect-video w-full items-center justify-center rounded border border-default bg-accented text-muted enabled:hover:text-highlighted" :disabled="file.file === null || failed || asked"
      :aria-label="t('chat.playVideo') + ' ' + file.name" data-video-play @click="asked = true"
    >
      <span v-if="failed" class="px-4 text-center text-xs">{{ t(why) }}</span>
      <UIcon v-else :name="asked ? 'i-lucide-loader-circle' : 'i-lucide-circle-play'" class="size-12" :class="asked ? 'animate-spin' : ''" />
    </button>
    <p class="flex min-w-0 items-center gap-2 text-xs text-dimmed">
      <span class="truncate">{{ file.name }}</span><span v-if="facts !== ''" class="shrink-0">{{ facts }}</span>
      <UButton v-if="file.file !== null && !failed" size="xs" variant="link" icon="i-lucide-panel-right-open" data-chat-file @click="emit('view', file)">{{ t('viewer.open') }}</UButton>
      <UButton v-if="download !== null && file.file !== null" size="xs" variant="link" icon="i-lucide-download" data-chat-download @click="download(chat, file)">{{ t('download') }}</UButton>
    </p>
  </div>
</template>
