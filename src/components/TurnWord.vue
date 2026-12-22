<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { nextWord, turnWords } from '../app/turn-words.js';
import type { ChatSettings } from '../protocol/index.js';
import { currentLang, t } from '../i18n.js';
import '../chat/words.js';

// The word of a running turn: another one every few seconds, a band of light runs over its letters. Who asked for less
// motion — the system or settings.json — sees one still word. A screen reader hears that the agent works, not the words.
// spec: brief/client-app.md#слова-хода (main repository)
// ref: references/hermes-agent/ui-tui/src/components/loaders.tsx@e96221fa:L18-L56 — a highlight band sweeping over text;
//      there by a timer of the program, here by the style, which costs no redraw of the component
const props = defineProps<{ settings: ChatSettings | null }>();
const EVERY = 9000;

const still = computed(() => props.settings?.prefersReducedMotion === true || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));
const words = computed(() => turnWords(currentLang(), props.settings?.spinnerVerbs ?? null));
const word = ref(nextWord(words.value, ''));
watch(words, (list) => {
  if (!list.includes(word.value)) {
    word.value = nextWord(list, word.value);
  }
});
const timer = setInterval(() => {
  if (!still.value) {
    word.value = nextWord(words.value, word.value);
  }
}, EVERY);
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <span data-turn-word><span class="sr-only">{{ t('working') }}</span><span aria-hidden="true" class="m-shimmer" :class="still ? 'm-still' : ''" :data-still="still || undefined">{{ word }}…</span></span>
</template>
