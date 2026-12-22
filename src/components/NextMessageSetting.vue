<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { modelParts } from '../app/dictation-models.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';
import ModelPick from './ModelPick.vue';
import '../chat/words.js';

// Who suggests the next message on this device: the model of the chat, a model of the list the agent gives this member,
// or nobody. Shown only where the agent can suggest.
// spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
const props = defineProps<{ session: Session; settings: SettingsStore }>();
const OFF = 'off';
const models = ref<string[]>([]);
onMounted(async () => {
  models.value = await props.session.suggestModels();
});
const items = computed(() => [
  { id: OFF, label: t('settings.nextMessage.none'), icon: 'i-lucide-ban' },
  ...models.value.map((id) => {
    const { name, provider } = modelParts(id);
    return { id, label: name, detail: provider, icon: 'i-lucide-message-square-text' };
  }),
]);
const value = computed(() => (props.settings.state.nextMessage === 'on' ? '' : props.settings.state.nextMessage));
</script>

<template>
  <ModelPick
    v-if="session.has('suggest')" name="next-message" :label="t('settings.nextMessage')" :auto="t('settings.nextMessage.auto')" :auto-detail="t('settings.nextMessage.chat')"
    :items="items" :value="value" :missing="t('voice.settings.missing')" :placeholder="t('model.search')" @choose="settings.set('nextMessage', $event === '' ? 'on' : $event)"
  />
</template>
