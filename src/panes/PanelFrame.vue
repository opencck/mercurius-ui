<script setup lang="ts">
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import PaneContext from './PaneContext.vue';
import type { PaneKind } from './panes.js';

// A panel of the console that is no chat: its list scrolls above, and below it — as the line under the input of a
// console — the switch of its context, pressed by its name too. Skills have no personal context, browser tabs no common one.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — контекст панели внизу
const props = defineProps<{ session: Session; kind: PaneKind; context: string; title: string }>();
const emit = defineEmits<{ context: [context: string] }>();

const only = (id: string): boolean => (props.kind === 'skills' ? !id.startsWith('member:') : props.kind === 'browser' ? id !== 'global' : true);
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-default" :data-panel-frame="kind">
    <!-- the tree of files and the list of commits scroll by themselves -->
    <div class="min-h-0 flex-1 overflow-x-hidden" :class="kind === 'files' || kind === 'commits' ? 'm-console' : 'overflow-y-auto p-2'">
      <slot />
    </div>
    <div class="flex shrink-0 flex-wrap items-center gap-x-3 border-t border-default px-3 py-0.5 text-[0.92em] text-muted" data-panel-status>
      <PaneContext :session="session" :context="context" :name="kind" :label="t('jobs.context')" :only="only" @context="emit('context', $event)">
        <span class="ml-2 truncate text-muted" data-panel-title>{{ title }}</span>
      </PaneContext>
    </div>
  </div>
</template>
