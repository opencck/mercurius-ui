<script setup lang="ts">
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import type { FilePane } from '../panes/panes.js';
import { contextOfSource, type FileRef } from '../protocol/index.js';
import CommitView from './CommitView.vue';
import FileView from './FileView.vue';
import HistoryPanel from './HistoryPanel.vue';

// A tab of the explorer by what it shows: a file, the commits of a file, a commit, a comparison of two.
// spec: brief/client-app.md#вкладка-файла-и-редактор (main repository)
defineProps<{
  session: Session; file: FilePane; images?: Images | undefined; download?: ((chat: string, file: FileRef) => void) | null | undefined; focus?: boolean; current?: string | null | undefined; beside?: boolean;
}>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();
</script>

<template>
  <CommitView v-if="file.view === 'commit' || file.view === 'compare'" :session="session" :file="file" @open="(pane, how) => emit('open', pane, how)" />
  <HistoryPanel v-else-if="file.view === 'history'" :session="session" :context="contextOfSource(file.source) ?? ''" :file="file" :current="current" :beside="beside === true" @open="(pane, how) => emit('open', pane, how)" />
  <FileView v-else :session="session" :file="file" :images="images" :download="download" :focus="focus === true" @open="(pane, how) => emit('open', pane, how)" />
</template>
