<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { defaultModel, modelParts, useLocalDictation, type DictationModel, type DictationModelList } from '../app/dictation-models.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';
import ModelPick from './ModelPick.vue';

// «Модель диктовки» in the settings: the agent's choice, the models of the member's list on the server and the models
// of this computer, each with how its words come — as the person speaks, after the recording, on this computer. The
// choice is kept on the device and acts on the dictation only.
// spec: brief/client-app.md#выбор-модели-диктовки (main repository)
// spec: brief/client-app.md#голос-в-настройках-клиента (main repository) — a list with a search, as the menu of a chat
const props = defineProps<{ session: Session; settings: SettingsStore }>();
const local = useLocalDictation();
const list = ref<DictationModelList | null>(null);
const localVersion = ref(0);
let offLocal: (() => void) | null = null;
onMounted(async () => {
  offLocal = local?.changed?.(() => localVersion.value++) ?? null;
  list.value = await props.session.dictationModels().catch(() => null);
});
onUnmounted(() => offLocal?.());
const localModels = computed(() => {
  void localVersion.value;
  return local?.models() ?? [];
});

const mark = (m: DictationModel): string => t(m.local === true ? 'dictation.model.local' : m.traits.includes('stream') ? 'dictation.model.stream' : 'dictation.model.whole');
const icon = (m: DictationModel): string => (m.local === true ? 'i-lucide-laptop' : m.traits.includes('stream') ? 'i-lucide-audio-lines' : 'i-lucide-mic');
const items = computed(() => [...localModels.value.map(m => ({ ...m, local: true })), ...(list.value?.models ?? [])]
  .map((m) => {
    // the provider beside the name: the same model may come from several
    const { name, provider } = modelParts(m.id, m.local === true);
    return { id: m.id, label: m.local === true ? m.title : name, detail: `${provider} · ${mark(m)}`, icon: icon(m) };
  }));
const shown = computed(() => list.value !== null || localModels.value.length > 0);
// the agent's choice names the model it takes now: the model of this computer first, else the server's
const autoDetail = computed(() => {
  const m = defaultModel(list.value, localModels.value);
  if (m === null) {
    return undefined;
  }
  const { name, provider } = modelParts(m.id, m.local === true);
  return `${m.local === true ? m.title : name} · ${provider}`;
});
</script>

<template>
  <ModelPick
    v-if="shown" name="dictation-model" :label="t('dictation.model')" :auto="t('dictation.model.default')" :auto-detail="autoDetail" :items="items"
    :value="settings.state.dictationModel" :missing="t('voice.settings.missing')" :placeholder="t('model.search')"
    @choose="settings.set('dictationModel', $event)"
  />
</template>
