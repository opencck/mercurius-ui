<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { BrowserTabRow } from '../protocol/index.js';
import './words.js';

// How a tab of the agent's browser looks: a small picture in the list, made anew when the list is, or a live one — the
// next picture is asked two seconds after the last came, and none while nobody sees the window. Only looking: the page
// gets no click and no key from here.
// spec: brief/internet.md#просмотр-вкладки (main repository)
const props = withDefaults(defineProps<{ session: Session; context: string; tab: BrowserTabRow; live?: boolean; /** changes when a small picture is to be made anew */ stamp?: number }>(), { live: false, stamp: 0 });

const EVERY = 2000;
const src = ref<string | null>(null);
/** the last answer had no picture: the page hangs or is gone; the one before stays, dimmed */
const stale = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let gone = false;
let asking = false;

async function next(): Promise<void> {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (asking || gone) {
    return;
  }
  if (document.visibilityState !== 'hidden') {
    asking = true;
    const { id, profile } = props.tab;
    const got = await props.session.browserShot(props.context, profile, id, !props.live);
    asking = false;
    if (props.tab.id === id) {
      stale.value = 'error' in got || got.jpeg === null;
      src.value = 'error' in got || got.jpeg === null ? src.value : 'data:image/jpeg;base64,' + got.jpeg;
    }
  }
  if (props.live && !gone) {
    timer = setTimeout(() => void next(), stale.value ? EVERY * 2 : EVERY);
  }
}

onMounted(() => void next());
onUnmounted(() => {
  gone = true;
  if (timer !== null) {
    clearTimeout(timer);
  }
});
watch(() => props.stamp, () => void next());
</script>

<template>
  <div class="relative flex aspect-[64/45] items-center justify-center overflow-hidden rounded border border-default bg-elevated" data-tab-picture :data-tab-live="live || undefined">
    <img v-if="src !== null" :src="src" alt="" class="size-full object-contain" :class="stale ? 'opacity-50' : ''" draggable="false">
    <UIcon v-else :name="stale ? 'i-lucide-image-off' : 'i-lucide-app-window'" class="size-6 text-dimmed" :class="stale ? '' : 'animate-pulse'" />
    <p v-if="stale && live" class="absolute inset-x-0 bottom-0 bg-elevated/90 px-2 py-1 text-center text-xs text-muted" role="status">{{ t('browserTabs.noPicture') }}</p>
  </div>
</template>
