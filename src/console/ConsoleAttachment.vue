<script setup lang="ts">
import { computed } from 'vue';
import { isTextFile, type Images } from '../app/images.js';
import { factsOf, type MediaKind } from '../app/parts.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import { usePreview } from './preview.js';
import '../viewer/words.js';
import './words.js';

// A file of a message as a line of the console: the mark of its kind, the name, what is known of it. The pointer over
// it shows a picture or a card; a press pins the picture or the player under the line; one more opens the picture
// whole, as a video and a text do at once. A file of another kind is saved by a press, and every file by the button at the end of its line. The words of a voice are text of the feed at once.
// spec: brief/client-app.md#вложения-в-консоли (main repository)
const props = defineProps<{
  chat: string; file: FileRef; media: MediaKind; images?: Images | undefined; pinned: boolean;
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
}>();
/** `view` — the file opens in the viewer panel */
const emit = defineEmits<{ toggle: []; view: [file: FileRef] }>();

const MARKS: Record<MediaKind, string> = { image: '▣', audio: '♪', video: '▶', file: '▤', unknown: '◇' };
const name = computed(() => (props.file.kind === 'voice' ? t('voice.message') : props.file.name));
const facts = computed(() => factsOf(props.file, t('console.units')).join(' · '));
const shows = computed(() => props.images !== undefined && props.file.file !== null && (props.media === 'image' || props.media === 'audio'));
const canSave = computed(() => props.download != null && props.file.file !== null);
/** a video and a text open in the viewer panel at once */
const opens = computed(() => props.images !== undefined && props.file.file !== null && (props.media === 'video' || (props.media === 'file' && isTextFile(props.file.name, props.file.mime))));
const saves = computed(() => !shows.value && !opens.value && canSave.value);
const presses = computed(() => shows.value || opens.value || saves.value);

const url = computed(() => {
  // read the version: what finished loading draws
  void props.images?.version.value;
  return props.pinned && shows.value ? props.images!.url(props.chat, props.file.file!) : null;
});
const failed = computed(() => {
  void props.images?.version.value;
  return props.pinned && shows.value && props.images!.failed(props.chat, props.file.file!);
});
const preview = usePreview({ images: () => props.images, chat: () => props.chat, file: () => props.file.file, picture: () => props.media === 'image' && !props.pinned });
const { at } = preview;
const placed = computed(() => (at.value === null ? {} : {
  left: String(Math.min(at.value.x + 12, Math.max(0, window.innerWidth - 340))) + 'px',
  ...(at.value.y > window.innerHeight / 2 ? { bottom: String(window.innerHeight - at.value.y + 12) + 'px' } : { top: String(at.value.y + 12) + 'px' }),
}));
const hint = computed(() => (shows.value ? t(props.media === 'audio' ? 'console.play' : 'console.pin') : opens.value ? t('viewer.open') : saves.value ? t('download') : ''));

function press(): void {
  preview.leave();
  if (shows.value) {
    if (props.pinned && props.media === 'image' && url.value !== null) {
      emit('view', props.file);
    } else {
      emit('toggle');
    }
  } else if (opens.value) {
    emit('view', props.file);
  } else if (saves.value) {
    props.download!(props.chat, props.file);
  }
}
</script>

<template>
  <div :data-console-file="media">
    <div class="flex min-w-0 items-baseline gap-[1ch]">
      <component
        :is="presses ? 'button' : 'p'" :type="presses ? 'button' : undefined" class="m-line min-w-0 text-start" :class="presses ? 'm-press' : ''"
        :aria-expanded="shows ? pinned : undefined" data-console-file-line @click.stop="press" @pointerenter="preview.enter" @pointerleave="preview.leave"
      >
        <span class="m-quiet">{{ MARKS[media] }}</span>
        <span class="min-w-0 truncate"><span class="m-md-code-inline">{{ name }}</span><span v-if="facts !== ''" class="m-quiet"> · {{ facts }}</span></span>
      </component>
      <button v-if="canSave" type="button" class="m-quiet m-press shrink-0" :aria-label="t('download') + ' ' + file.name" data-console-download @click.stop="download!(chat, file)">[↓ {{ t('download') }}]</button>
    </div>
    <div v-if="pinned && shows" class="m-line pb-1">
      <span />
      <div>
        <img
          v-if="media === 'image' && url !== null" :src="url" :alt="file.name" class="max-h-64 max-w-full cursor-zoom-in" role="button" tabindex="0" :title="t('console.openImage')" data-console-image
          @click.stop="emit('view', file)" @keydown.enter="emit('view', file)"
        >
        <audio v-else-if="media === 'audio' && url !== null" :src="url" controls autoplay class="h-8 max-w-full" />
        <span v-else :class="failed ? 'm-failed' : 'm-dim'">{{ t(failed ? 'console.cannotShow' : 'loading') }}</span>
        <button type="button" class="m-dim m-press" data-console-unpin @click.stop="emit('toggle')">{{ t('console.hide') }}</button>
      </div>
    </div>
    <p v-if="file.transcript" class="m-line" data-transcript><span class="m-dim">└</span><span class="whitespace-pre-wrap break-words">{{ file.transcript }}</span></p>
    <Teleport to="body">
      <div v-if="at !== null" class="m-code pointer-events-none fixed z-50 max-w-80 rounded border border-default bg-default p-2 font-mono text-xs text-default shadow-lg" :style="placed" data-console-preview>
        <img v-if="media === 'image' && preview.url.value !== null" :src="preview.url.value" :alt="file.name" class="max-h-60 max-w-full">
        <p class="m-strong break-all">{{ file.name }}</p>
        <p v-if="facts !== '' || file.mime !== null" class="m-quiet">{{ [file.mime, facts].filter(Boolean).join(' · ') }}</p>
        <p v-if="hint !== ''" class="m-dim">{{ hint }}</p>
      </div>
    </Teleport>
  </div>
</template>
