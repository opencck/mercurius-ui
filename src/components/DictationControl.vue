<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useDictation } from '../app/dictation.js';
import { resolveChoice, useLocalDictation, type DictationModelList } from '../app/dictation-models.js';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';

// The switch of the voice input in the header and the sign of a dictation: while it is on, holding the space bar
// dictates into the input. Unavailable — and saying why — when the agent does not recognise speech or this device
// cannot record. Off by default: a held space bar is no surprise to anyone who did not ask for it. Its icon tells the
// way a dictation goes now: sound lines — the agent recognises a stream, the words come while the person speaks; a
// microphone — the recording goes whole when the space bar is let go.
// spec: brief/client-app.md#диктовка-удержанием-пробела (main repository) — переключатель «голосовой ввод»
// spec: brief/client-app.md#потоковая-диктовка (main repository) — значок по режиму
// spec: brief/client-app.md#выбор-модели-диктовки (main repository) — режим выбранной модели
const props = defineProps<{ session: Session; settings: SettingsStore }>();

const on = computed(() => props.settings.state.voiceInput === 'on');
const local = useLocalDictation();
const list = ref<DictationModelList | null>(null);
/** bumped when the models of this computer change, so the choice is read again */
const localVersion = ref(0);
const choice = computed(() => {
  void localVersion.value;
  return resolveChoice(props.settings.state.dictationModel, list.value, local?.models() ?? []);
});
const dictation = useDictation(props.session, () => on.value, undefined, undefined, () => choice.value, local);
// the list follows the agent: a service that came up or fell changes it; asked again with the features
let asking: ReturnType<typeof setInterval> | null = null;
let offLocal: (() => void) | null = null;
const load = async (): Promise<void> => {
  // a reload that fails keeps the list known before: a blink of the link is no reason to forget the choice
  const got = await props.session.dictationModels().catch(() => null);
  if (got !== null || !props.session.has('dictation.models')) {
    list.value = got;
  }
};
// the agent's features change (a service came up or fell, a stream broke): the list may have changed too
watch(() => props.session.agent.value.features, () => void load());
onMounted(() => {
  void load();
  asking = setInterval(() => void load(), 60000);
  offLocal = local?.changed?.(() => localVersion.value++) ?? null;
});
onUnmounted(() => {
  if (asking !== null) {
    clearInterval(asking);
  }
  offLocal?.();
});
const live = computed(() => on.value && dictation.available.value && dictation.mode.value === 'stream');
const icon = computed(() => (!on.value || !dictation.available.value ? 'i-lucide-mic-off' : live.value ? 'i-lucide-audio-lines' : 'i-lucide-mic'));
const hint = computed(() => (!dictation.available.value ? dictation.why.value : !on.value ? t('dictation.offHint')
  : t(live.value ? 'dictation.onHintStream' : 'dictation.onHint') + (choice.value.kind === 'missing' ? '. ' + t('dictation.model.missing') : '')));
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
    :icon="icon"
    :disabled="!dictation.available.value"
    :aria-pressed="on"
    :aria-label="t('dictation.switch')"
    :title="hint"
    data-dictation-switch
    :data-dictation-mode="on && dictation.available.value ? dictation.mode.value : 'off'"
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
