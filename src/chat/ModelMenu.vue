<script setup lang="ts">
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatInfo, ChatModels } from '../protocol/index.js';
import './words.js';

// The model and the thinking effort of a chat as a menu: "Auto" (the model of a role, as the agent picks it) or one of
// the models the agent offers, and below "Auto" or a level of effort. Shown as a menu only to who may choose — the
// server serves `model` and `chat.info` told a choice; to others the words in the slot stay plain. The lists are
// asked when the menu opens; a server that offers no effort shows the models alone.
// spec: brief/models.md#модель-чата (main repository)
// spec: brief/models.md#усилие-чата (main repository)
const props = defineProps<{ session: Session; chat: string; info: ChatInfo | null }>();
const emit = defineEmits<{ changed: [] }>();

const open = ref(false);
const list = ref<ChatModels | null>(null);
const can = computed(() => props.session.has('model') && props.info !== null && props.info.choice !== null);
const choice = computed(() => (list.value !== null ? list.value.choice : props.info?.choice?.model ?? null));
const effort = computed(() => (list.value !== null ? list.value.effort : props.info?.choice?.effort ?? null));

watch(open, async (now) => {
  if (!now) {
    return;
  }
  const at = props.chat;
  const got = await props.session.chatModels(at);
  if (at === props.chat && got !== null) {
    list.value = got;
  }
});
watch(() => props.chat, () => {
  list.value = null;
  open.value = false;
});

async function choose(model: string | null): Promise<void> {
  if (model === choice.value) {
    return;
  }
  if (await props.session.setChatModel(props.chat, model)) {
    if (list.value !== null) {
      list.value = { ...list.value, choice: model };
    }
    emit('changed');
  }
}

async function chooseEffort(level: string | null): Promise<void> {
  if (level === effort.value) {
    return;
  }
  if (await props.session.setChatEffort(props.chat, level)) {
    if (list.value !== null) {
      list.value = { ...list.value, effort: level };
    }
    emit('changed');
  }
}

const items = computed(() => {
  // under "Auto" the header names the model of the role: it is what "Auto" means now
  const auto = props.info?.choice?.model === null ? props.info.model : null;
  const first = [{
    label: t('model.auto'), description: auto ?? t('model.autoHint'), type: 'checkbox' as const, checked: choice.value === null, onSelect: () => void choose(null),
  }];
  const models = (list.value?.items ?? []).map(m => ({
    label: m.model, description: m.roles.join(', '), type: 'checkbox' as const, checked: choice.value === m.model, onSelect: () => void choose(m.model),
  }));
  const levels = list.value?.efforts ?? [];
  // under "Auto" the effort the roles give now, as the head tells it
  const byRoles = props.info?.choice?.effort === null ? props.info.effort : null;
  const efforts = levels.length === 0 ? [] : [
    { label: t('effort'), type: 'label' as const },
    { label: t('model.auto'), description: byRoles ?? t('effort.autoHint'), type: 'checkbox' as const, checked: effort.value === null, onSelect: () => void chooseEffort(null) },
    ...levels.map(level => ({ label: level, type: 'checkbox' as const, checked: effort.value === level, onSelect: () => void chooseEffort(level) })),
  ];
  return [first, models, efforts].filter(g => g.length > 0);
});
</script>

<template>
  <UDropdownMenu v-if="can" v-model:open="open" :items="items" :content="{ align: 'start' }" :ui="{ content: 'max-h-[70vh] max-w-[90vw]' }">
    <button type="button" class="inline-flex min-w-0 max-w-full items-center gap-0.5 hover:text-default" :title="t('model.choose')" data-model-menu>
      <span class="truncate"><slot /></span><UIcon name="i-lucide-chevron-down" class="shrink-0" />
    </button>
  </UDropdownMenu>
  <slot v-else />
</template>
