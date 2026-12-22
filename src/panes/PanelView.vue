<script setup lang="ts">
import { computed } from 'vue';
import type { Session } from '../app/session.js';
import BrowserTabsList from '../browser/BrowserTabsList.vue';
import DaemonsList from '../daemons/DaemonsList.vue';
import { t } from '../i18n.js';
import JobsList from '../jobs/JobsList.vue';
import MachinesList from '../machines/MachinesList.vue';
import SubagentsList from '../subagents/SubagentsList.vue';
import ManagePanel from './ManagePanel.vue';
import PanelFrame from './PanelFrame.vue';
import { PANEL_TITLE, paneContextOf, paneKindOf } from './panes.js';
import '../browser/words.js';
import '../daemons/words.js';
import '../machines/words.js';
import '../subagents/words.js';

// A panel of the console that is no chat, by its pane `<kind>:<context>`: the list of its kind in the frame with the
// switch of the context below.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
const props = defineProps<{ session: Session; chat: string }>();
const emit = defineEmits<{ context: [context: string]; skill: [project: number | null, name: string] }>();

const kind = computed(() => paneKindOf(props.chat) ?? 'jobs');
const context = computed(() => paneContextOf(props.chat));
</script>

<template>
  <PanelFrame :session="session" :kind="kind" :context="context" :title="t(PANEL_TITLE[kind])" @context="emit('context', $event)">
    <JobsList v-if="kind === 'jobs'" :session="session" :context="context" />
    <BrowserTabsList v-else-if="kind === 'browser'" :session="session" :context="context" />
    <MachinesList v-else-if="kind === 'machines'" :session="session" :context="context" />
    <SubagentsList v-else-if="kind === 'subagents'" :session="session" :context="context" />
    <DaemonsList v-else-if="kind === 'daemons'" :session="session" :context="context" />
    <ManagePanel v-else :session="session" :kind="kind === 'mcp' ? 'mcp' : 'skills'" :context="context" @skill="(project, name) => emit('skill', project, name)" />
  </PanelFrame>
</template>
