<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isTextFile, type Images } from '../app/images.js';
import { factsOf, mediaOf } from '../app/parts.js';
import { usePlayer } from '../app/player.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import CodeBlock from '../render/CodeBlock.js';
import { languageOfFile } from '../render/languages.js';
import '../console/words.js';
import './words.js';

// A file of a chat: a picture, a sound, a video (none starts by itself), a text as code. Whatever the file holds, it is
// drawn as text: no markup of it is run or rendered. Anything else is named with what is known of it, to be saved.
// spec: brief/client-app.md#панель-просмотра (main repository)
const props = defineProps<{ chat: string; file: FileRef; images: Images }>();

const media = computed(() => mediaOf(props.file));
const kind = computed(() => (props.file.file === null ? 'none'
  : media.value === 'image' || media.value === 'audio' || media.value === 'video' ? media.value
    : isTextFile(props.file.name, props.file.mime) ? 'text' : 'none'));
/** a sound and a video are read by parts as they play, whatever their size */
const plays = computed(() => kind.value === 'audio' || kind.value === 'video');
const player = usePlayer({ chat: () => props.chat, file: () => props.file, images: () => props.images, autostart: () => plays.value });
const url = computed(() => {
  void props.images.version.value;
  return plays.value ? player.url.value : kind.value === 'image' ? props.images.url(props.chat, props.file.file!) : null;
});
const failed = computed(() => {
  void props.images.version.value;
  return plays.value ? player.failed.value : kind.value === 'image' && props.images.failed(props.chat, props.file.file!);
});
/** undefined — being read, null — cannot be shown */
const text = ref<string | null | undefined>(undefined);
const full = ref(false);
watch(() => [props.chat, props.file.file, kind.value] as const, async ([chat, file, what]) => {
  full.value = false;
  text.value = undefined;
  if (what === 'text') {
    const got = await props.images.text(chat, file!);
    if (chat === props.chat && file === props.file.file) {
      text.value = got;
    }
  }
}, { immediate: true });
const cannot = computed(() => kind.value === 'none' || failed.value || (kind.value === 'text' && text.value === null));
const facts = computed(() => [props.file.mime, ...factsOf(props.file, t('console.units'))].filter(Boolean).join(' · '));
</script>

<template>
  <div class="flex min-h-full flex-col" :data-viewer-file="kind">
    <div v-if="cannot" class="m-auto p-6 text-center" data-viewer-card>
      <p class="m-strong break-all">{{ file.name }}</p>
      <p v-if="facts !== ''" class="m-quiet">{{ facts }}</p>
      <p class="m-quiet mt-2">{{ t('viewer.cannot') }}</p>
    </div>
    <div v-else-if="kind === 'text' && typeof text === 'string'" class="p-3"><CodeBlock :text="text" :lang="languageOfFile(file.name)" :limit="Infinity" /></div>
    <button
      v-else-if="kind === 'image' && url !== null" type="button" class="m-auto flex p-2" :class="full ? '!cursor-zoom-out' : 'max-h-full max-w-full !cursor-zoom-in'"
      :title="t('viewer.fit')" :aria-pressed="full" data-viewer-image @click="full = !full"
    >
      <img :src="url" :alt="file.name" :class="full ? 'max-w-none' : 'max-h-[calc(100vh-6rem)] max-w-full object-contain'" draggable="false">
    </button>
    <audio v-else-if="kind === 'audio' && url !== null" :src="url" controls class="m-auto w-full max-w-md p-3" @error="player.error" @loadedmetadata="player.ready" />
    <video v-else-if="kind === 'video' && url !== null" :src="url" controls playsinline class="m-auto max-h-[calc(100vh-6rem)] max-w-full" data-viewer-video @error="player.error" @loadedmetadata="player.ready" />
    <p v-else class="m-quiet m-auto">{{ t('loading') }}</p>
  </div>
</template>
