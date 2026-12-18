<script setup lang="ts">
import USwitch from '@nuxt/ui/components/Switch.vue';
import { computed, onMounted, ref } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';
import { modelParts } from '../app/dictation-models.js';
import DictationModelPicker from './DictationModelPicker.vue';
import ModelPick from './ModelPick.vue';
import '../chat/words.js';

// «Голос» in the settings of the client: what this device does with sound, each only where the agent has it — the
// model of the dictation, the voice the answers of a live conversation are said with, whether a conversation tells the
// voices apart. Kept on the device; the settings of the agent (MEDIA_SPEAKERS, the lists) are not changed here.
// spec: brief/client-app.md#голос-в-настройках-клиента (main repository)
const props = defineProps<{ session: Session; settings: SettingsStore }>();
const voices = ref<{ id: string; title: string }[]>([]);
onMounted(async () => {
  voices.value = (await props.session.speechVoices().catch(() => null)) ?? [];
});
const canVoice = computed(() => props.session.has('conversation.voice') && voices.value.length > 0);
const canSpeakers = computed(() => props.session.has('conversation.speakers'));
const voiceItems = computed(() => voices.value.map((v) => {
  const { name, provider } = modelParts(v.id);
  return { id: v.id, label: name, detail: provider, icon: 'i-lucide-volume-2' };
}));
const speakers = computed({
  get: () => props.settings.state.speakers === 'on',
  set: (on: boolean) => props.settings.set('speakers', on ? 'on' : 'off'),
});
</script>

<template>
  <div class="flex flex-col gap-3" data-voice-settings>
    <!-- the switch of the voices right under the dictation model: a line of its own keeps the menu narrow -->
    <div class="flex flex-col gap-1.5" data-voice-row>
      <DictationModelPicker :session="session" :settings="settings" />
      <label v-if="canSpeakers" class="flex items-center gap-2 text-xs text-muted" :title="t('voice.settings.speakersHint')" data-speakers-setting>
        <USwitch v-model="speakers" size="sm" :aria-label="t('voice.settings.speakers')" />
        <span>{{ t('voice.settings.speakers') }}</span>
      </label>
    </div>
    <ModelPick
      v-if="canVoice" name="voice-model" :label="t('voice.settings.voice')" :auto="t('voice.settings.voiceAuto')" :items="voiceItems"
      :value="settings.state.voiceModel" :missing="t('voice.settings.missing')" :placeholder="t('model.search')"
      @choose="settings.set('voiceModel', $event)"
    />
  </div>
</template>
