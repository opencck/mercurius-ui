<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { FileRef } from '../protocol/index.js';
import FilesPanel from './FilesPanel.vue';
import { shareGit, type GitPlace } from './git.js';
import HistoryPanel from './HistoryPanel.vue';
import './words.js';

// The files of a context and its commits in one place, where there is no room for two panels: beside a chat and on the
// page of a project. The commits are offered only where there is a repository.
// spec: brief/client-app.md#панель-истории (main repository) — вид «чат»
const props = defineProps<{
  session: Session; context: string; current?: string | null | undefined; download?: ((chat: string, file: FileRef) => void) | null | undefined; beside?: boolean;
}>();
const emit = defineEmits<{ open: [pane: string, how: 'preview' | 'stay' | 'beside'] }>();

const side = ref<'files' | 'commits'>('files');
const git = shallowRef<GitPlace | null>(null);
let release: (() => void) | undefined;
let turn = 0;
watch([() => props.context, () => props.session.has('explorer.history')] as const, async ([context, has]) => {
  const mine = ++turn;
  release?.();
  release = undefined;
  git.value = null;
  if (!has) {
    return;
  }
  const got = await props.session.explorerSources(context);
  if (mine === turn && !('error' in got) && got[0] !== undefined) {
    const shared = shareGit(props.session, got[0].id);
    const done = shared?.place.use(() => false);
    git.value = shared?.place ?? null;
    release = () => {
      done?.();
      shared?.release();
    };
  }
}, { immediate: true });
onBeforeUnmount(() => {
  turn++;
  release?.();
});
const offered = computed(() => (git.value?.repos.value.length ?? 0) > 0);
const shown = computed(() => (offered.value ? side.value : 'files'));
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" data-explorer-side>
    <div v-if="offered" class="flex shrink-0 gap-1 px-2 pt-1 text-xs" role="tablist">
      <button
        v-for="s in (['files', 'commits'] as const)" :key="s" type="button" role="tab" class="rounded px-2 py-0.5" :class="shown === s ? 'bg-elevated font-medium text-highlighted' : 'text-muted hover:text-default'"
        :aria-selected="shown === s" :data-side="s" @click="side = s"
      >
        {{ t(s + '.title') }}
      </button>
    </div>
    <FilesPanel v-show="shown === 'files'" class="min-h-0 flex-1" :session="session" :context="context" :current="current" :download="download" :beside="beside === true" @open="(pane, how) => emit('open', pane, how)" />
    <HistoryPanel v-if="shown === 'commits'" class="min-h-0 flex-1" :session="session" :context="context" :current="current" :beside="beside === true" @open="(pane, how) => emit('open', pane, how)" />
  </div>
</template>
