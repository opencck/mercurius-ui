<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { t } from '../i18n.js';
import type { RepoOnScreen } from './git.js';
import './words.js';

// The exchange with remote repositories, in sight under the files and over the commits: the words are those of git, the
// same in every language, and what each does is told when it is pointed at.
// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const props = defineProps<{ repo: RepoOnScreen; /** what goes on now */ busy: string | null | undefined }>();
const emit = defineEmits<{ act: [id: 'fetch' | 'pull' | 'push' | 'remotes'] }>();
const buttons = computed(() => [
  { id: 'fetch' as const, icon: 'i-lucide-cloud-download', count: 0 },
  { id: 'pull' as const, icon: 'i-lucide-arrow-down-to-line', count: props.repo.status?.behind ?? 0 },
  // a commit goes from a branch: without either there is nothing to push
  ...(props.repo.branch !== '' && props.repo.head !== '' ? [{ id: 'push' as const, icon: 'i-lucide-arrow-up-from-line', count: props.repo.status?.ahead ?? 0 }] : []),
  { id: 'remotes' as const, icon: 'i-lucide-server', count: 0 },
]);
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-center gap-1 px-2 py-0.5 text-xs" role="group" :aria-label="t('git.remotes')" data-git-exchange>
    <button
      v-for="b in buttons" :key="b.id" type="button" class="flex items-center gap-1 rounded px-1.5 py-0.5 text-muted hover:bg-elevated hover:text-default disabled:opacity-50" :title="t('git.' + b.id)" :aria-label="t('git.' + b.id)"
      :disabled="busy != null && b.id !== 'remotes'" :data-git-do="b.id" @click="emit('act', b.id)"
    >
      <UIcon :name="busy === b.id ? 'i-lucide-loader-circle' : b.icon" class="size-3.5 shrink-0" :class="{ 'animate-spin': busy === b.id }" />{{ b.id }}<span v-if="b.count > 0" class="tabular-nums">{{ b.count }}</span>
    </button>
  </div>
</template>
