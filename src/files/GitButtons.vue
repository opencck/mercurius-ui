<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { t } from '../i18n.js';
import type { RepoOnScreen } from './git.js';
import './words.js';

// The exchange with remote repositories, in sight in the line of the branch and over the commits: signs alone, what each
// does is told when it is pointed at; a number is of the commits that wait.
// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const props = defineProps<{ repo: RepoOnScreen; /** what goes on now */ busy: string | null | undefined; /** there is no remote repository to exchange with */ bare?: boolean | undefined }>();
const emit = defineEmits<{ act: [id: 'fetch' | 'pull' | 'push' | 'remotes'] }>();
const buttons = computed(() => [
  { id: 'fetch' as const, icon: 'i-lucide-cloud-download', count: 0 },
  { id: 'pull' as const, icon: 'i-lucide-arrow-down-to-line', count: props.repo.status?.behind ?? 0 },
  // a commit goes from a branch: without either there is nothing to push
  ...(props.repo.branch !== '' && props.repo.head !== '' ? [{ id: 'push' as const, icon: 'i-lucide-arrow-up-from-line', count: props.repo.status?.ahead ?? 0 }] : []),
  { id: 'remotes' as const, icon: 'i-lucide-server', count: 0 },
]);
/** Without a remote repository the exchange is dimmed and says why; the way to add one stays. */
const idle = (id: string): boolean => props.bare === true && id !== 'remotes';
function labelOf(b: { id: string; count: number }): string {
  if (props.bare === true) {
    return b.id === 'remotes' ? t('git.firstRemote') : t('git.' + b.id) + '. ' + t('git.needsRemote');
  }
  return t('git.' + b.id) + (b.count > 0 ? ': ' + b.count : '');
}
function press(id: 'fetch' | 'pull' | 'push' | 'remotes'): void {
  if (!idle(id)) {
    emit('act', id);
  }
}
</script>

<template>
  <div class="flex shrink-0 items-center text-xs" role="group" :aria-label="t('git.remotes')" data-git-exchange>
    <button
      v-for="b in buttons" :key="b.id" type="button" class="flex h-6 min-w-6 items-center justify-center gap-0.5 rounded px-1 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 pointer-coarse:h-8 pointer-coarse:min-w-8" :class="idle(b.id) ? 'cursor-default text-dimmed opacity-50' : [bare === true ? 'text-primary' : 'text-muted hover:text-default', 'hover:bg-elevated']" :title="labelOf(b)" :aria-label="labelOf(b)"
      :disabled="busy != null && b.id !== 'remotes'" :aria-disabled="idle(b.id) || undefined" :data-git-do="b.id" @click="press(b.id)"
    >
      <UIcon :name="busy === b.id ? 'i-lucide-loader-circle' : b.icon" class="size-3.5 shrink-0" :class="{ 'animate-spin': busy === b.id }" /><span v-if="b.count > 0 && !idle(b.id)" class="font-medium tabular-nums text-default">{{ b.count }}</span>
    </button>
  </div>
</template>
