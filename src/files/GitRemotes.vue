<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { GitAccesses, GitActed, GitRemote, GitRemotes } from '../protocol/index.js';
import { plainText } from './names.js';
import '../chat/words.js';
import './words.js';

// The remote repositories of one repository: their addresses and by what the member gets in. Only the names of secrets
// and keys come here, never what is in them. An address is somebody's text: it is drawn as text, never as a link.
// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const props = defineProps<{ session: Session; source: string; repo: string }>();
const emit = defineEmits<{ close: [] }>();

const known = shallowRef<GitRemotes | null>(null);
const accesses = shallowRef<GitAccesses>({ secrets: [], keys: [] });
const error = ref('');
const busy = ref(false);
/** the remote whose address is being changed; '' — a new one */
const editing = ref<string | null>(null);
const dropping = ref<string | null>(null);
const name = ref('');
const url = ref('');
let gone = false;

async function read(): Promise<void> {
  const got = await props.session.gitRemotes(props.source, props.repo);
  if (gone) {
    return;
  }
  if ('error' in got) {
    error.value = got.error;
    return;
  }
  known.value = got;
  if (!got.own) {
    const names = await props.session.gitAccesses(props.source);
    if (!gone && !('error' in names)) {
      accesses.value = names;
    }
  }
}
onMounted(read);
onBeforeUnmount(() => (gone = true));

async function act(asked: Promise<GitActed | { error: string }>): Promise<boolean> {
  busy.value = true;
  error.value = '';
  const got = await asked;
  if (gone) {
    return false;
  }
  busy.value = false;
  error.value = 'error' in got ? got.error : got.state === 'done' || got.state === 'nothing' ? '' : t('git.did.' + got.state) + (got.text === '' ? '' : ' ' + plainText(got.text));
  await read();
  return error.value === '';
}
function edit(r: GitRemote | null): void {
  editing.value = r?.name ?? '';
  name.value = r?.name ?? (items.value.some(i => i.name === 'origin') ? '' : 'origin');
  url.value = r?.url ?? '';
  error.value = '';
}
async function save(): Promise<void> {
  if (!busy.value && name.value.trim() !== '' && url.value.trim() !== ''
    && await act(props.session.gitAct(props.source, props.repo, 'remote.set', { name: name.value.trim(), url: url.value.trim() }))) {
    editing.value = null;
  }
}
async function drop(r: GitRemote): Promise<void> {
  if (dropping.value !== r.name) {
    dropping.value = r.name;
    return;
  }
  dropping.value = null;
  await act(props.session.gitAct(props.source, props.repo, 'remote.drop', { name: r.name, agreed: true }));
}

const items = computed(() => known.value?.items ?? []);
const web = (r: GitRemote): boolean => r.url.startsWith('https://');
/** what may be chosen for the address: a secret for https, a key for ssh; the chosen one stays in the list even when it is gone */
function choices(r: GitRemote): string[] {
  const names = web(r) ? accesses.value.secrets : accesses.value.keys;
  return r.access === null || names.includes(r.access.name) ? names : [r.access.name, ...names];
}
const choose = (r: GitRemote, chosen: string, user: string): Promise<boolean> => act(props.session.gitAccess(props.source, r.url, web(r) ? 'secret' : 'key', chosen, web(r) ? user.trim() : ''));
</script>

<template>
  <UModal open :title="t('git.remotes')" :description="known?.own ? t('git.access.own') : t('git.access.note')" @update:open="(v: boolean) => { if (!v) emit('close'); }">
    <template #body>
      <div class="space-y-3 text-sm" data-git-remotes>
        <p v-if="known === null && error === ''" class="text-muted">{{ t('loading') }}</p>
        <p v-else-if="known !== null && items.length === 0" class="text-muted">{{ t('git.noRemotes') }}</p>
        <div v-for="r in items" :key="r.name" class="space-y-1 border-b border-default pb-3" :data-git-remote="r.name">
          <div class="flex items-center gap-1">
            <span class="min-w-0 flex-1 truncate font-medium text-highlighted">{{ plainText(r.name) }}</span>
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" :disabled="busy" :aria-label="t('git.editRemote')" :title="t('git.editRemote')" data-git-remote-edit @click="edit(r)" />
            <UButton size="xs" :color="dropping === r.name ? 'error' : 'neutral'" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="t('git.dropRemote')" :title="t('git.dropRemote')" data-git-remote-drop @click="drop(r)" @blur="dropping = null">
              <template v-if="dropping === r.name">{{ fill('git.dropRemoteSure', { name: plainText(r.name) }) }}</template>
            </UButton>
          </div>
          <p class="break-all font-mono text-xs text-muted">{{ plainText(r.url) }}</p>
          <p v-if="!r.usable" class="text-xs text-warning">{{ t('git.unusable') }}</p>
          <div v-else-if="known?.own === false" class="flex flex-wrap items-center gap-2">
            <select class="min-w-0 max-w-full rounded border border-default bg-default px-1 py-1 text-xs" :value="r.access?.name ?? ''" :disabled="busy" :aria-label="t('git.access')" data-git-access @change="choose(r, ($event.target as HTMLSelectElement).value, r.access?.user ?? '')">
              <option value="">{{ t('git.access.none') }}</option>
              <option v-for="n in choices(r)" :key="n" :value="n">{{ fill(web(r) ? 'git.access.secret' : 'git.access.key', { name: plainText(n) }) }}</option>
            </select>
            <input
              v-if="web(r) && r.access !== null" class="min-w-0 flex-1 rounded border border-default bg-default px-1 py-1 text-xs" :value="r.access.user" :placeholder="t('git.access.user')" :aria-label="t('git.access.user')" :disabled="busy" maxlength="100"
              data-git-user @change="choose(r, r.access!.name, ($event.target as HTMLInputElement).value)"
            >
          </div>
        </div>
        <form v-if="editing !== null" class="space-y-2" @submit.prevent="save">
          <UInput v-if="editing === ''" v-model="name" size="sm" class="w-full" maxlength="64" :placeholder="t('git.remoteName')" :aria-label="t('git.remoteName')" data-git-remote-name />
          <UInput v-model="url" size="sm" class="w-full" maxlength="1000" placeholder="https://github.com/…/….git" :aria-label="t('git.address')" autofocus data-git-remote-url />
          <div class="flex justify-end gap-2">
            <UButton size="sm" color="neutral" variant="ghost" @click="editing = null">{{ t('cancel') }}</UButton>
            <UButton size="sm" type="submit" :loading="busy" :disabled="name.trim() === '' || url.trim() === ''" data-git-remote-save>{{ t('save') }}</UButton>
          </div>
        </form>
        <p v-if="error !== ''" class="break-words text-error" role="alert" data-git-remote-error>{{ error }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-between gap-2">
        <UButton v-if="editing === null && known !== null" color="neutral" variant="soft" icon="i-lucide-plus" data-git-remote-add @click="edit(null)">{{ t('git.addRemote') }}</UButton>
        <UButton class="ms-auto" color="neutral" variant="ghost" @click="emit('close')">{{ t('text.close') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
