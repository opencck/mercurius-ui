<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatInfo, ChatModels } from '../protocol/index.js';
import ModelList from './ModelList.vue';
import { own } from '../state/index.js';
import './words.js';

// The model and the thinking effort of a chat as a menu: "Auto" (the model of a role, as the agent picks it) or one of
// the models the agent offers, and below "Auto" or a level of effort. Shown as a menu only to who may choose — the
// server serves `model` and `chat.info` told a choice; to others the words in the slot stay plain. The lists are
// asked when the menu opens; a server that offers no effort shows the models alone. The menu is a popover: it keeps
// inside the window (flips up, takes the height there is) and its list scrolls.
// spec: brief/models.md#модель-чата (main repository)
// spec: brief/models.md#усилие-чата (main repository)
// spec: brief/models.md#модель-чата-по-категориям (main repository) — the other categories in a row over the list; a
//      choice changed elsewhere reads the open menu again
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
async function reload(): Promise<void> {
  const at = props.chat;
  const got = await props.session.chatModels(at);
  if (at === props.chat && got !== null) {
    list.value = got;
  }
}
watch(() => props.chat, () => {
  list.value = null;
  open.value = false;
});
watch(() => own(props.session.agent.value.choices, props.chat) ?? 0, (now, before) => {
  if (now !== before && open.value) {
    void reload();
  }
});

async function chooseIn(category: string, model: string | null): Promise<void> {
  const known = list.value?.categories.find(c => c.category === category);
  if (known === undefined || known.choice === model) {
    return;
  }
  if (await props.session.setChatModel(props.chat, model, category)) {
    if (list.value !== null) {
      list.value = { ...list.value, categories: list.value.categories.map(c => (c.category === category ? { ...c, choice: model } : c)) };
    }
    emit('changed');
  }
}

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

// under "Auto" the head names the model and the effort of the role: it is what "Auto" means now
const autoModel = computed(() => (props.info?.choice?.model === null ? props.info.model : null));
const autoEffort = computed(() => (props.info?.choice?.effort === null ? props.info.effort : null));
</script>

<template>
  <UPopover v-if="can" v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <button type="button" class="inline-flex min-w-0 max-w-full items-center gap-0.5 hover:text-default" :title="t('model.choose')" data-model-menu>
      <span class="inline-flex min-w-0 items-center gap-1 truncate"><slot /></span><UIcon name="i-lucide-chevron-down" class="shrink-0" />
    </button>
    <template #content>
      <ModelList
        :items="list?.items ?? []" :choice="choice" :efforts="list?.efforts ?? []" :effort="effort" :auto-model="autoModel" :auto-effort="autoEffort"
        :categories="list?.categories ?? []"
        @model="choose" @effort="chooseEffort" @category="chooseIn"
      />
    </template>
  </UPopover>
  <slot v-else />
</template>
