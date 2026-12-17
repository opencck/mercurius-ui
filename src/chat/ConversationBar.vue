<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import type { Conversation } from '../app/conversation.js';
import { t } from '../i18n.js';

// The bar of a live conversation, in place of the input while it lasts: the red dot and the time (the microphone is
// on), what is being heard, the last answer of the agent — said aloud when the voice is on, styled as a line of the
// conversation without it — and the voice switch and the end.
// spec: brief/client-app.md#живой-разговор (main repository)
const props = defineProps<{ conversation: Conversation }>();
const c = props.conversation;
const clock = computed(() => `${Math.floor(c.seconds.value / 60)}:${String(c.seconds.value % 60).padStart(2, '0')}`);
</script>

<template>
  <div class="flex flex-1 flex-col gap-1 rounded-md border border-primary/40 bg-primary/5 px-3 py-2" role="status" aria-live="polite" data-conversation>
    <div class="flex items-center gap-2 text-sm">
      <span class="size-2 shrink-0 rounded-full bg-error" :class="c.phase.value === 'listening' ? 'animate-pulse' : ''" aria-hidden="true" />
      <span class="font-mono text-xs">{{ clock }}</span>
      <span class="text-xs text-muted">{{ c.phase.value === 'starting' ? t('conversation.starting') : c.speaking.value ? t('conversation.speaking') : t('conversation.listening') }}</span>
      <span class="flex-1" />
      <UButton
        v-if="c.canVoice.value" size="xs" color="neutral" variant="ghost"
        :icon="c.voice.value ? 'i-lucide-volume-2' : 'i-lucide-volume-x'"
        :aria-pressed="c.voice.value" :aria-label="t('conversation.voice')" :title="t('conversation.voice')"
        data-conversation-voice @click="c.voice.value = !c.voice.value"
      />
      <UButton size="xs" color="error" variant="soft" icon="i-lucide-phone-off" :label="t('conversation.end')" data-conversation-end @click="c.stop()" />
    </div>
    <p v-if="c.heard.value !== ''" class="text-sm italic text-muted" data-conversation-heard>{{ c.heard.value }}…</p>
    <p v-if="c.answer.value !== ''" class="flex items-start gap-1.5 text-sm" data-conversation-answer>
      <UIcon :name="c.speaking.value ? 'i-lucide-audio-lines' : 'i-lucide-message-circle'" class="mt-0.5 shrink-0 text-primary" />
      <span class="line-clamp-3 whitespace-pre-wrap break-words">{{ c.answer.value }}</span>
    </p>
  </div>
</template>
