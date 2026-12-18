<script setup lang="ts">
import USwitch from '@nuxt/ui/components/Switch.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, onMounted, ref } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';
import { modelParts } from '../app/dictation-models.js';
import DictationModelPicker from './DictationModelPicker.vue';
import ModelPick from './ModelPick.vue';
import '../chat/words.js';

// «Голос» in the settings of the client, in two parts, each only where the agent has it. «Диктовка» — the model of
// the dictation by the space bar (a model of the server or of this computer). «Живой разговор» — always recognised by
// a stream of the server, named here, whatever the dictation takes; whether its voices are told apart and the voice
// its answers are said with. Kept on the device; the settings of the agent (MEDIA_SPEAKERS, the lists) are not
// changed here.
// spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
const props = defineProps<{ session: Session; settings: SettingsStore }>();
const voices = ref<{ id: string; title: string }[]>([]);
const talkModel = ref<string | null>(null);
onMounted(async () => {
  [voices.value, talkModel.value] = await Promise.all([
    props.session.speechVoices().catch(() => null).then(v => v ?? []),
    props.session.conversationModel().catch(() => null),
  ]);
});
const canTalk = computed(() => props.session.has('conversation'));
const canVoice = computed(() => props.session.has('conversation.voice') && voices.value.length > 0);
const canSpeakers = computed(() => props.session.has('conversation.speakers'));
const talkParts = computed(() => (talkModel.value === null ? null : modelParts(talkModel.value)));
const voiceItems = computed(() => voices.value.map((v) => {
  const { name, provider } = modelParts(v.id);
  return { id: v.id, label: name, detail: provider, icon: 'i-lucide-volume-2' };
}));
// the agent's choice is the first voice of its list: the one tried first
const voiceAuto = computed(() => {
  const first = voices.value[0];
  if (first === undefined) {
    return undefined;
  }
  const { name, provider } = modelParts(first.id);
  return `${name} · ${provider}`;
});
const speakers = computed({
  get: () => props.settings.state.speakers === 'on',
  set: (on: boolean) => props.settings.set('speakers', on ? 'on' : 'off'),
});
</script>

<template>
  <div class="flex flex-col gap-3" data-voice-settings>
    <DictationModelPicker :session="session" :settings="settings" />
    <section v-if="canTalk" class="flex flex-col gap-1.5" aria-labelledby="m-settings-talk" data-talk-settings>
      <span id="m-settings-talk" class="text-xs text-muted">{{ t('voice.settings.talk') }}</span>
      <p v-if="talkParts !== null" class="flex min-w-0 items-center gap-1.5 text-xs" :title="t('voice.settings.talkModelHint')" data-talk-model>
        <UIcon name="i-lucide-audio-lines" class="shrink-0 text-muted" />
        <span class="min-w-0 truncate">{{ talkParts.name }}</span>
        <span class="shrink-0 text-dimmed">{{ talkParts.provider }} · {{ t('voice.settings.onServer') }}</span>
      </p>
      <label v-if="canSpeakers" class="flex items-center gap-2 text-xs text-muted" :title="t('voice.settings.speakersHint')" data-speakers-setting>
        <USwitch v-model="speakers" size="sm" :aria-label="t('voice.settings.speakers')" />
        <span>{{ t('voice.settings.speakers') }}</span>
      </label>
      <ModelPick
        v-if="canVoice" name="voice-model" :label="t('voice.settings.voice')" :auto="t('voice.settings.voiceAuto')" :auto-detail="voiceAuto" :items="voiceItems"
        :value="settings.state.voiceModel" :missing="t('voice.settings.missing')" :placeholder="t('model.search')"
        @choose="settings.set('voiceModel', $event)"
      />
    </section>
  </div>
</template>
