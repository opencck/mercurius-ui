<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { Session } from '../app/session.js';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { GitActed, GitOp, GitRemote, GitRemotes as RemotesTold } from '../protocol/index.js';
import type { RepoOnScreen } from './git.js';
import GitAuthorDialog from './GitAuthorDialog.vue';
import GitRemotes from './GitRemotes.vue';
import { plainMessage, plainText } from './names.js';
import '../chat/words.js';
import './words.js';

// What a person does to one repository: the index, a commit, the changes thrown away, the exchange with a remote one.
// The owner gives it a key of the source and the repository: another repository is another component, so an answer or a
// question of the former one never lands in it. What cannot be taken back is asked first, in the words of what will be
// done: how many files, to which branch, to which address.
// spec: brief/client-app.md#действия-git-и-удалённые-репозитории (main repository)
const props = defineProps<{ session: Session; source: string; repo: RepoOnScreen; /** the message and the buttons are shown */ open: boolean }>();
const emit = defineEmits<{ done: [] }>();

type Ask = { title: string; text: string; action: string; danger: boolean; error: string; busy: boolean; run: () => Promise<GitActed | { error: string }>; after?: (() => void) | undefined };
const ask = ref<Ask | null>(null);
const dialog = ref<'remotes' | 'author' | null>(null);
/** where the commits go: chosen before they do */
const push = shallowRef<{ items: GitRemote[]; to: string; head: string; branch: string } | null>(null);
const busy = ref<string | null>(null);
const note = ref<{ text: string; bad: boolean } | null>(null);
const key = String(props.session.agent.value.member?.id ?? 0) + '\n' + props.source + '\n' + props.repo.path;
const message = ref(drafts.get(key) ?? '');
watch(message, text => drafts.set(key, text), { flush: 'sync' });
let gone = false;
onBeforeUnmount(() => (gone = true));

const machine = computed(() => props.source.startsWith('machine:'));
const staged = computed(() => props.repo.status?.items.filter(i => i.index !== null && i.index !== 'conflict').length ?? 0);
const loose = computed(() => props.repo.status?.items.some(i => i.work !== null) ?? false);
const where = computed(() => (props.repo.path === '' ? '/' : plainText(props.repo.path)));

/** What came of it, in words; '' — it is done. */
function wordsOf(got: GitActed | { error: string }): string {
  if ('error' in got) {
    return got.error;
  }
  return got.state === 'done' ? '' : t('git.did.' + got.state) + (got.text === '' ? '' : '\n' + plainMessage(got.text));
}
const act = (op: GitOp, fields: Record<string, unknown> = {}, repo = props.repo.path): Promise<GitActed | { error: string }> => props.session.gitAct(props.source, repo, op, fields);

/** One deed at a time; null — another one goes on, or nobody looks any more. */
async function run(op: string, deed: () => Promise<GitActed | { error: string }>): Promise<GitActed | { error: string } | null> {
  if (busy.value !== null) {
    return null;
  }
  busy.value = op;
  note.value = null;
  const got = await deed();
  emit('done');
  if (gone) {
    return null;
  }
  busy.value = null;
  return got;
}
function tell(got: GitActed | { error: string }, done = ''): void {
  const words = wordsOf(got);
  const left = 'error' in got || got.skipped.length === 0 || got.state === 'asks' ? '' : fill('git.skipped', { names: got.skipped.slice(0, 5).map(plainText).join(', ') + (got.skipped.length > 5 ? '…' : '') });
  const text = [words === '' ? done : words, left].filter(x => x !== '').join('\n');
  note.value = text === '' ? null : { text, bad: (words !== '' && !('state' in got && got.state === 'nothing')) || left !== '' };
}

/** `paths` — files or folders of the repository; null — everything changed; `repo` — another one: a submodule is a row of the one around it */
async function put(paths: string[] | null, on: boolean, repo?: string): Promise<void> {
  const got = await run(on ? 'stage' : 'unstage', () => act(on ? 'stage' : 'unstage', paths === null ? {} : { paths }, repo));
  if (got === null) {
    return;
  }
  const secret = 'state' in got && got.state === 'asks' ? got.skipped[0] : undefined;
  if (secret === undefined) {
    tell(got);
    return;
  }
  ask.value = { title: t('git.stage'), text: fill('git.secretAsk', { name: plainText(secret) }), action: t('git.stage'), danger: true, error: '', busy: false, run: () => act('stage', { paths, agreed: true }, repo) };
}
function askRestore(path: string): void {
  ask.value = {
    title: t('git.restore'), text: fill('git.restoreAsk', { name: plainText(path) }) + ' ' + t(machine.value ? 'git.restoreLost' : 'git.restoreKept'), action: t('git.restore'), danger: true, error: '', busy: false,
    run: () => act('restore', { paths: [path], head: false, agreed: true }),
  };
}
async function askCommit(): Promise<void> {
  const status = props.repo.status;
  const text = message.value.trim();
  if (busy.value !== null || status === null || text === '' || staged.value === 0) {
    return;
  }
  let as = t('git.asMachine');
  if (!machine.value) {
    busy.value = 'commit';
    const author = await props.session.gitAuthor();
    if (gone) {
      return;
    }
    busy.value = null;
    if ('error' in author) {
      tell(author);
      return;
    }
    if (author.name === '') {
      wanted = true;
      dialog.value = 'author';
      return;
    }
    as = fill('git.as', { name: plainText(author.name), mail: plainText(author.mail) });
  }
  ask.value = {
    title: t('git.commit'), text: fill('git.commitAsk', { n: staged.value + (status.more ? '+' : ''), repo: where.value, branch: props.repo.branch === '' ? '—' : plainText(props.repo.branch) }) + ' ' + as, action: t('git.commit'), danger: false, error: '', busy: false,
    run: () => act('commit', { message: text, head: status.head, branch: status.branch, staged: status.staged, agreed: true }),
    after: () => {
      message.value = '';
      note.value = { text: t('git.done.commit'), bad: false };
    },
  };
}
/** the commit waits for the name of its author */
let wanted = false;
function authorSaved(): void {
  dialog.value = null;
  if (wanted) {
    wanted = false;
    void askCommit();
  }
}

async function confirm(): Promise<void> {
  const at = ask.value;
  if (at === null || at.busy) {
    return;
  }
  ask.value = { ...at, busy: true, error: '' };
  const got = await run('ask', at.run);
  if (gone) {
    return;
  }
  const words = got === null ? t('git.did.busy') : wordsOf(got);
  if (words !== '') {
    ask.value = { ...at, busy: false, error: words };
    return;
  }
  ask.value = null;
  at.after?.();
}

/** how many addresses there are to go to; null — not known: then nothing is taken away */
const reach = ref<number | null>(null);
const bare = computed(() => reach.value === 0);
async function look(): Promise<RemotesTold | { error: string }> {
  const got = await props.session.gitRemotes(props.source, props.repo.path);
  reach.value = 'error' in got ? null : got.items.filter(r => r.usable).length;
  return got;
}
onMounted(look);
// one may be added past this panel, by the agent or in a terminal: looked for again with the state, while there is none
watch(() => props.repo.status, () => {
  if (bare.value && dialog.value === null) {
    void look();
  }
});
function remotesClosed(): void {
  dialog.value = null;
  void look();
}
/** The addresses the app goes to; the one the branch follows is the first. */
async function remotes(): Promise<GitRemote[] | null> {
  const got = await look();
  if (gone) {
    return null;
  }
  if ('error' in got) {
    tell(got);
    return null;
  }
  const follows = props.repo.status?.upstream ?? '';
  const rank = (r: GitRemote): number => (follows.startsWith(r.name + '/') ? 0 : r.name === 'origin' ? 1 : 2);
  const items = got.items.filter(r => r.usable).sort((a, b) => rank(a) - rank(b));
  if (items.length === 0) {
    dialog.value = 'remotes';
    return null;
  }
  return items;
}
async function exchange(op: 'fetch' | 'pull' | 'push'): Promise<void> {
  if (busy.value !== null) {
    return;
  }
  note.value = null;
  busy.value = op;
  const items = await remotes();
  if (gone) {
    return;
  }
  busy.value = null;
  const first = items?.[0];
  if (items === null || first === undefined) {
    return;
  }
  if (op === 'push') {
    push.value = { items, to: first.name, head: props.repo.status?.head ?? '', branch: props.repo.branch };
    return;
  }
  const got = await run(op, () => act(op, { name: first.name, url: first.url }));
  if (got !== null) {
    tell(got, t('git.done.' + op));
  }
}
const target = computed(() => push.value?.items.find(r => r.name === push.value?.to));
const pushError = ref('');
async function send(): Promise<void> {
  const at = push.value;
  const to = target.value;
  if (at === null || to === undefined || busy.value !== null) {
    return;
  }
  pushError.value = '';
  const got = await run('push', () => act('push', { name: to.name, url: to.url, branch: at.branch, head: at.head, agreed: true }));
  if (got === null) {
    return;
  }
  pushError.value = 'state' in got && got.state === 'nothing' ? '' : wordsOf(got);
  if (pushError.value === '') {
    push.value = null;
    tell(got, t('git.done.push'));
  }
}
function start(id: string): void {
  if (id === 'fetch' || id === 'pull' || id === 'push') {
    void exchange(id);
  } else if (id === 'remotes' || id === 'author') {
    wanted = false;
    dialog.value = id;
  }
}
defineExpose({ put, askRestore, start, busy, bare });
</script>

<script lang="ts">
/** what was typed and not committed, by the member, the source and the repository; it lives as long as the page does */
const drafts = new Map<string, string>();
</script>

<template>
  <div class="shrink-0" :data-git-acts="repo.path">
    <form v-if="open" class="space-y-1 border-t border-default px-2 py-1.5" @submit.prevent="askCommit">
      <textarea
        v-model="message" rows="2" maxlength="5000" class="block max-h-40 w-full resize-y rounded border border-default bg-default px-2 py-1 text-sm" :placeholder="t('git.message')" :aria-label="t('git.message')" data-git-message
        @keydown.ctrl.enter.prevent="askCommit" @keydown.meta.enter.prevent="askCommit"
      />
      <div class="flex flex-wrap items-center gap-1">
        <UButton size="xs" type="submit" icon="i-lucide-git-commit-horizontal" :loading="busy === 'commit'" :disabled="busy !== null || staged === 0 || message.trim() === ''" :title="staged === 0 ? t('git.nothingStaged') : undefined" data-git-commit>{{ t('git.commit') }}<template v-if="staged > 0"> ({{ staged }})</template></UButton>
        <UButton class="ms-auto" size="xs" color="neutral" variant="ghost" icon="i-lucide-list-plus" :disabled="busy !== null || !loose" :title="t('git.stageAll')" :aria-label="t('git.stageAll')" data-git-stage-all @click="put(null, true)" />
        <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-list-minus" :disabled="busy !== null || staged === 0" :title="t('git.unstageAll')" :aria-label="t('git.unstageAll')" data-git-unstage-all @click="put(null, false)" />
      </div>
    </form>
    <p v-if="note !== null" class="max-h-32 overflow-y-auto whitespace-pre-wrap break-words px-3 py-0.5 text-xs" :class="note.bad ? 'text-error' : 'text-muted'" :role="note.bad ? 'alert' : 'status'" data-git-note>{{ note.text }}</p>
    <ConfirmDialog v-if="ask !== null" open :title="ask.title" :text="ask.text" :action="ask.action" :danger="ask.danger" :error="ask.error" :busy="ask.busy" @confirm="confirm" @cancel="ask = null" />
    <ConfirmDialog
      v-if="push !== null" open :title="t('git.push')" :text="`${where} · ${plainText(push.branch)} · ${push.head.slice(0, 8)}. ${t('git.pushAsk')}`" :action="t('git.push')" :error="pushError" :busy="busy !== null" @confirm="send" @cancel="push = null; pushError = ''"
    >
      <label class="flex items-center gap-2 text-sm">{{ t('git.to') }}
        <select v-if="push.items.length > 1" class="min-w-0 rounded border border-default bg-default px-1 py-1" :value="push.to" data-git-push-to @change="push = { ...push!, to: ($event.target as HTMLSelectElement).value }">
          <option v-for="r in push.items" :key="r.name" :value="r.name">{{ plainText(r.name) }}</option>
        </select>
        <span v-else>{{ plainText(push.to) }}</span>
      </label>
      <p class="mt-1 break-all font-mono text-xs text-muted" data-git-push-url>{{ plainText(target?.url ?? '') }}</p>
    </ConfirmDialog>
    <GitRemotes v-if="dialog === 'remotes'" :session="session" :source="source" :repo="repo.path" @close="remotesClosed" />
    <GitAuthorDialog v-if="dialog === 'author'" :session="session" @saved="authorSaved" @close="dialog = null" />
  </div>
</template>
