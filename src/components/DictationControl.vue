<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { useDictation } from '../app/dictation.js';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';

// The switch of the voice input in the header and the sign of a dictation: while it is on, holding the space bar
// dictates into the input. Unavailable — and saying why — when the agent does not recognise speech or this device
// cannot record. Off by default: a held space bar is no surprise to anyone who did not ask for it.
// spec: brief/client-app.md#диктовка-удержанием-пробела (main repository) — переключатель «голосовой ввод»
const props = defineProps<{ session: Session; settings: SettingsStore }>();

const on = computed(() => props.settings.state.voiceInput === 'on');
const dictation = useDictation(props.session, () => on.value);
const clock = computed(() => `${Math.floor(dictation.seconds.value / 60)}:${String(dictation.seconds.value % 60).padStart(2, '0')}`);

function toggle(): void {
  props.settings.set('voiceInput', on.value ? 'off' : 'on');
  dictation.problem.value = '';
}
</script>

<template>
  <UButton
    size="sm"
    variant="ghost"
    :color="on && dictation.available.value ? 'primary' : 'neutral'"
    :icon="on ? 'i-lucide-mic' : 'i-lucide-mic-off'"
    :disabled="!dictation.available.value"
    :aria-pressed="on"
    :aria-label="t('dictation.switch')"
    :title="dictation.available.value ? t(on ? 'dictation.onHint' : 'dictation.offHint') : dictation.why.value"
    data-dictation-switch
    @click="toggle"
  />
  <Teleport to="body">
    <div
      v-if="dictation.phase.value !== 'idle' || dictation.problem.value !== ''"
      class="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-default bg-default px-3 py-1 text-sm shadow"
      role="status"
      aria-live="polite"
      data-dictation-status
    >
      <template v-if="dictation.phase.value === 'recording'">
        <span class="size-2 animate-pulse rounded-full bg-error" />
        <span>{{ fill('dictation.recording', { time: clock }) }}</span>
        <span v-if="dictation.partial.value !== ''" class="max-w-md truncate text-muted" data-dictation-partial>{{ dictation.partial.value.slice(-80) }}</span>
      </template>
      <template v-else-if="dictation.phase.value === 'recognising'">
        <UIcon name="i-lucide-loader-circle" class="animate-spin" />
        <span>{{ t('dictation.recognising') }}</span>
      </template>
      <template v-else>
        <span class="text-error">{{ dictation.problem.value }}</span>
        <button type="button" class="text-dimmed hover:text-default" :aria-label="t('cancel')" @click="dictation.problem.value = ''">×</button>
      </template>
    </div>
  </Teleport>
</template>
