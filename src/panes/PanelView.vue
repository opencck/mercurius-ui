<script setup lang="ts">
import { computed } from 'vue';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import BrowserTabsList from '../browser/BrowserTabsList.vue';
import DaemonsList from '../daemons/DaemonsList.vue';
import FilesPanel from '../files/FilesPanel.vue';
import FilePaneView from '../files/FilePaneView.vue';
import HistoryPanel from '../files/HistoryPanel.vue';
import { t } from '../i18n.js';
import JobsList from '../jobs/JobsList.vue';
import MachinesList from '../machines/MachinesList.vue';
import type { FileRef } from '../protocol/index.js';
import SubagentsList from '../subagents/SubagentsList.vue';
import ManagePanel from './ManagePanel.vue';
import PanelFrame from './PanelFrame.vue';
import { PANEL_NEEDS, PANEL_TITLE, filePaneOf, isPanel, paneContextOf, paneKindOf } from './panes.js';
import '../browser/words.js';
import '../daemons/words.js';
import '../machines/words.js';
import '../subagents/words.js';

// A panel of the console that is no chat, by its pane `<kind>:<context>`: the list of its kind in the frame with the
// switch of the context below; or a file of a source. A file shown in a way of a later version is only named.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = withDefaults(defineProps<{
  session: Session; chat: string; images?: Images | undefined; download?: ((chat: string, file: FileRef) => void) | null | undefined;
  /** the file on screen now, marked in the tree */
  current?: string | null | undefined;
  /** a file the keyboard goes to */
  focus?: boolean;
  /** panes stand beside one another here */
  beside?: boolean;
  /** the size of what is shown, percent */
  zoom?: number;
}>(), { images: undefined, download: undefined, current: undefined, zoom: 100 });
const emit = defineEmits<{ context: [context: string]; skill: [project: number | null, name: string]; run: [part: { run: number; goal: string }]; file: [pane: string, how: 'preview' | 'stay' | 'beside']; drag: [pane: string, e: DragEvent] }>();

const file = computed(() => filePaneOf(props.chat));

const kind = computed(() => paneKindOf(props.chat) ?? 'jobs');
const context = computed(() => paneContextOf(props.chat));
// the pane stays where it is: a service that came back shows its list again
const off = computed(() => {
  const needs = PANEL_NEEDS[kind.value];
  return needs !== null && props.session.agent.value.member !== null && !props.session.agent.value.features.includes(needs);
});
</script>

<template>
  <div class="flex h-full min-h-0 min-w-0 flex-col" :data-pane="chat" :data-zoom="zoom === 100 ? undefined : zoom" :style="zoom === 100 ? undefined : { zoom: String(zoom / 100) }">
    <FilePaneView v-if="file !== null" class="m-console min-h-0 flex-1" :session="session" :file="file" :images="images" :download="download" :focus="focus === true" :current="current" :beside="beside === true" @open="(pane, how) => emit('file', pane, how)" />
    <p v-else-if="!isPanel(chat)" class="p-4 text-sm text-muted" data-pane-later>{{ t('files.later') }}</p>
    <PanelFrame v-else class="min-h-0 flex-1" :session="session" :kind="kind" :context="context" :title="t(PANEL_TITLE[kind])" @context="emit('context', $event)">
      <p v-if="off" class="p-4 text-sm text-muted" role="status" data-panel-off>{{ t('panes.off') }}</p>
      <FilesPanel v-else-if="kind === 'files'" :session="session" :context="context" :current="current" :download="download" :beside="beside === true" @drag="(pane, e) => emit('drag', pane, e)" @open="(pane, how) => emit('file', pane, how)" />
      <HistoryPanel v-else-if="kind === 'commits'" :session="session" :context="context" :current="current" :beside="beside === true" @open="(pane, how) => emit('file', pane, how)" />
      <JobsList v-else-if="kind === 'jobs'" :session="session" :context="context" />
      <BrowserTabsList v-else-if="kind === 'browser'" :session="session" :context="context" :download="download" />
      <MachinesList v-else-if="kind === 'machines'" :session="session" :context="context" />
      <SubagentsList v-else-if="kind === 'subagents'" :session="session" :context="context" opens @run="emit('run', $event)" />
      <DaemonsList v-else-if="kind === 'daemons'" :session="session" :context="context" />
      <ManagePanel v-else :session="session" :kind="kind === 'mcp' ? 'mcp' : 'skills'" :context="context" @skill="(project, name) => emit('skill', project, name)" />
    </PanelFrame>
  </div>
</template>
