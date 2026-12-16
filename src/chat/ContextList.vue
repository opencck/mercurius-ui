<script setup lang="ts">
import { computed } from 'vue';
import PickList from '../components/PickList.vue';
import { t } from '../i18n.js';
import type { ChatContextItem } from '../protocol/index.js';
import { contextIcon } from './context-icon.js';
import './words.js';

// What the menu of the context shows: the contexts the member may take, each with the mark of its kind, and a search.
// spec: brief/client-app.md#контекст-беседы-в-клиентском-приложении (main repository)
const props = defineProps<{ items: ChatContextItem[]; current: string | null }>();
const emit = defineEmits<{ pick: [id: string] }>();

const sections = computed(() => [{ items: props.items.map(c => ({ id: c.id, label: c.title, icon: contextIcon(c.kind) })) }]);
</script>

<template>
  <PickList name="context" :sections="sections" :current="current" :placeholder="t('context.search')" @pick="emit('pick', $event)" />
</template>
