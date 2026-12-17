<script setup lang="ts">
import USelect from '@nuxt/ui/components/Select.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useLocalDictation, type DictationModel, type DictationModelList } from '../app/dictation-models.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';

// «Модель диктовки» in the settings: the agent's choice, the models of the member's list on the server and the models
// of this computer, each with how its words come — as the person speaks, after the recording, on this computer. The
// choice is kept on the device and acts on the dictation only.
// spec: brief/client-app.md#выбор-модели-диктовки (main repository)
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
/** not a model reference (MODEL_REF takes no '*'): the agent's choice */
const DEFAULT = '*';
const items = computed(() => {
  const models = [...localModels.value.map(m => ({ ...m, local: true })), ...(list.value?.models ?? [])];
  const chosen = props.settings.state.dictationModel;
  const known = chosen === '' || models.some(m => m.id === chosen);
  return [
    { label: t('dictation.model.default'), value: DEFAULT },
    ...models.map(m => ({ label: `${m.title} — ${mark(m)}`, value: m.id })),
    // a choice gone from the list stays visible, so the person sees what the device keeps
    ...(known ? [] : [{ label: `${chosen} — ${t('dictation.model.missing')}`, value: chosen }]),
  ];
});
const value = computed({
  get: () => (props.settings.state.dictationModel === '' ? DEFAULT : props.settings.state.dictationModel),
  set: (v: string) => props.settings.set('dictationModel', v === DEFAULT ? '' : v),
});
const shown = computed(() => list.value !== null || localModels.value.length > 0);
</script>

<template>
  <div v-if="shown" class="flex flex-col gap-1" data-dictation-model>
    <span id="m-settings-dictation-model" class="text-xs text-muted">{{ t('dictation.model') }}</span>
    <USelect v-model="value" :items="items" size="sm" aria-labelledby="m-settings-dictation-model" class="w-full" />
  </div>
</template>
