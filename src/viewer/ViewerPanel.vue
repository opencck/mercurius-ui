<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { stepsByMessage } from '../app/feed.js';
import { useBack } from '../app/guards.js';
import type { Images } from '../app/images.js';
import type { Session } from '../app/session.js';
import type { Viewer } from '../app/viewer.js';
import { projectName } from '../app/sidebar.js';
import { t } from '../i18n.js';
import { projectOfContext } from '../panes/panes.js';
import type { FileRef, RunSteps } from '../protocol/index.js';
import BrowserTabsList from '../browser/BrowserTabsList.vue';
import ExplorerColumn from '../files/ExplorerColumn.vue';
import CodeBlock from '../render/CodeBlock.js';
import DiffBlock from '../render/DiffBlock.js';
import { own, personalChat, type Step } from '../state/index.js';
import ViewerFile from './ViewerFile.vue';
import ViewerSkill from './ViewerSkill.vue';
import ViewerSteps from './ViewerSteps.vue';
import { watchRun } from './watch.js';
import './words.js';

// What a feed only names, whole: the steps of a turn, code, changes, a file. One panel for both views; the view says
// where it stands — a column at the side of a chat, over the consoles, the whole window where there is no room. Esc and
// the step back close it, and the keyboard returns to where it was opened from.
// spec: brief/client-app.md#панель-просмотра (main repository)
const props = defineProps<{
  viewer: Viewer;
  session: Session;
  /** none — the view opens no files of chats */
  images?: Images | undefined;
  mode: 'side' | 'over' | 'full';
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
  /** the view can open the chat of a run */
  opensChats?: boolean;
  /** the chat on the screen: a run of it needs no way to its chat */
  here?: string | null;
  /** a link in the text of a skill; without it links are text */
  openLink?: ((url: string) => void) | undefined;
}>();
const emit = defineEmits<{ open: [chat: string] }>();

const root = ref<HTMLElement | null>(null);
const stepsView = ref<InstanceType<typeof ViewerSteps> | null>(null);
const target = computed(() => props.viewer.target.value);
const large = ref(false);
const at = computed(() => (large.value ? 'full' : props.mode));
/** it covers what lies under it: the keyboard stays inside */
const covers = computed(() => at.value !== 'side');

/** the run of a link: undefined — being read, null — none for this member */
const run = ref<RunSteps | null | undefined>(undefined);
const going = computed(() => target.value?.kind === 'run' && run.value?.going === true);
/** how near the end of the panel still counts as the end */
const NEAR = 40;
watch(target, (v, _, onCleanup) => {
  run.value = undefined;
  if (v?.kind !== 'run') {
    return;
  }
  onCleanup(watchRun({
    read: () => props.session.runSteps(v.run),
    online: () => props.session.agent.value.connection === 'online',
    show: (got) => {
      // a run that goes on is watched from its end; who scrolled up to read is left there
      const box = root.value?.querySelector<HTMLElement>('[data-viewer-scroll]') ?? null;
      const follow = run.value === undefined
        ? got?.going === true && v.focus === null
        : box !== null && box.scrollHeight - box.scrollTop - box.clientHeight < NEAR;
      run.value = got;
      if (follow) {
        void nextTick(() => {
          const end = root.value?.querySelector<HTMLElement>('[data-viewer-scroll]');
          if (end != null) {
            end.scrollTop = end.scrollHeight;
          }
        });
      }
    },
  }));
}, { immediate: true });
const chatOfRun = computed(() => (target.value?.kind === 'run' ? run.value?.chat ?? null : null));

const steps = computed<Step[]>(() => {
  const v = target.value;
  if (v?.kind !== 'steps') {
    return [];
  }
  const c = own(props.session.agent.value.conversations, v.chat);
  if (c === undefined) {
    return [];
  }
  // what was in the tail when it was opened goes over a message as the turn goes on
  return v.message !== null ? stepsByMessage(c).get(v.message) ?? [] : c.tail.length > 0 ? c.tail : c.messages.findLast(m => m.steps !== undefined)?.steps ?? [];
});
/** The steps of the run as they were read, with what the chat was told since: a step that ended, one that began. */
const runSteps = computed<Step[]>(() => {
  const v = target.value;
  const read = run.value?.steps ?? [];
  if (v?.kind !== 'run' || v.chat === '' || run.value?.going !== true) {
    return read;
  }
  const live = (own(props.session.agent.value.conversations, v.chat)?.tail ?? []).filter(s => s.info?.run === v.run);
  const told = new Map(live.map(s => [s.id, s] as const));
  const known = new Set(read.map(s => s.id));
  return [...read.map(s => (s.state === 'running' ? told.get(s.id) ?? s : s)), ...live.filter(s => !known.has(s.id))];
});
/** A link names a step by its number (an older agent made the id of it), the feed by its id. */
const runFocus = computed<string | null>(() => {
  const focus = target.value?.kind === 'run' ? target.value.focus : null;
  return typeof focus === 'number' ? run.value?.steps.find(s => s.row === focus)?.id ?? 's' + String(focus) : focus;
});
const title = computed(() => {
  const v = target.value;
  return v === null ? '' : v.kind === 'run' && v.title !== undefined ? v.title : v.kind === 'steps' || v.kind === 'run' ? t(going.value ? 'viewer.stepsGoing' : 'viewer.steps') : v.kind === 'file' ? v.file.name : v.kind === 'skill' ? v.name : v.kind === 'explorer' ? filesOf(v.context) : v.kind === 'tab' ? t('browserTabs.title') : v.kind === 'diff' ? v.file.path ?? t('viewer.changes') : v.lang === '' ? t('viewer.code') : v.lang;
});
/** the files of a project are named by it */
function filesOf(context: string): string {
  const project = projectOfContext(context);
  return t('files.title') + (project === null ? '' : ' — ' + projectName(props.session.agent.value, project));
}
const detailOf = (step: number) => {
  const v = target.value;
  return v === null ? Promise.resolve(null) : v.kind === 'run' ? props.session.runStep(v.run, step) : props.session.stepDetail(v.chat, step, true);
};

// what belongs to a chat goes with it: left, deleted, taken away; so does what belongs to another member or agent
watch(() => props.session.agent.value, (agent) => {
  const v = target.value;
  if (v === null) {
    return;
  }
  if (agent.member === null || (v.chat !== '' && v.chat !== personalChat(agent.member.id) && agent.connection === 'online' && !Object.hasOwn(agent.chats, v.chat))) {
    props.viewer.keep(null);
  }
});
watch(target, (v, before) => {
  if (v === null) {
    large.value = false;
  } else if (before === null || !((v.kind === 'steps' || v.kind === 'run') && v.focus !== null)) {
    // the steps take the keyboard to the step named themselves
    void nextTick(() => {
      if (root.value !== null && !root.value.contains(document.activeElement)) {
        root.value.focus({ preventScroll: true });
      }
    });
  }
});
useBack(() => target.value !== null, () => props.viewer.close());

/** Something opened over the panel, or a line being edited, takes Esc first. */
const busy = (e: KeyboardEvent): boolean => e.defaultPrevented || e.target instanceof HTMLInputElement
  || (e.target instanceof HTMLTextAreaElement && !e.target.readOnly && root.value?.contains(e.target) === true)
  || document.querySelector('[data-context-menu], [role="dialog"][data-state="open"], [role="menu"][data-state="open"], [data-composer] [role="listbox"], [data-console] [role="listbox"]') !== null;
function onEsc(e: KeyboardEvent): void {
  if (e.key === 'Escape' && target.value !== null && !busy(e)) {
    // the same key stops a turn: not while there is a panel to close
    e.preventDefault();
    e.stopPropagation();
    props.viewer.close();
  }
}
/** What opens the panel closes it by itself when pressed again: a press there is not one past the panel. */
const OPENERS = '[data-console-whole], [data-code-whole], [data-console-file], [data-run-link], [data-manage-action="skill_show"]';
/** The panel lies over the consoles: a press past it puts it away, as anything that lies over a page. */
function onPress(e: PointerEvent): void {
  if (target.value !== null && at.value === 'over' && e.target instanceof Element && root.value?.contains(e.target) === false
    && e.target.closest(`${OPENERS}, [role="menu"], [role="dialog"]`) === null) {
    props.viewer.close();
  }
}
onMounted(() => {
  window.addEventListener('keydown', onEsc, true);
  window.addEventListener('pointerdown', onPress, true);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onEsc, true);
  window.removeEventListener('pointerdown', onPress, true);
  props.viewer.keep(null);
});

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Tab' && covers.value) {
    const all = [...root.value!.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], audio, video, [tabindex="0"]')];
    const edge = e.shiftKey ? all[0] : all.at(-1);
    if (all.length > 0 && (document.activeElement === edge || document.activeElement === root.value)) {
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])!.focus();
    }
    return;
  }
  stepsView.value?.onKey(e);
}
</script>

<template>
  <aside
    v-if="target !== null" ref="root" tabindex="-1" :role="covers ? 'dialog' : 'complementary'" :aria-modal="covers ? true : undefined" :aria-label="title" data-viewer :data-viewer-mode="at"
    class="flex min-h-0 min-w-0 flex-col border-default bg-default outline-none"
    :class="at === 'full' ? 'fixed inset-0 z-50' : at === 'over' ? 'absolute inset-y-0 end-0 z-[100] w-[min(720px,90%)] border-s shadow-xl' : 'w-[clamp(360px,40%,640px)] shrink-0 border-s'"
    @keydown="onKey"
  >
    <header class="flex shrink-0 items-center gap-1 border-b border-default px-3 py-1.5">
      <h2 class="min-w-0 flex-1 truncate text-sm font-medium text-highlighted" :title="title" data-viewer-title>{{ title }}</h2>
      <UButton
        v-if="target.kind === 'file' && download != null && target.file.file !== null" size="xs" color="neutral" variant="ghost" icon="i-lucide-download" :aria-label="t('download')" :title="t('download')"
        data-viewer-download @click="download(target.chat, target.file)"
      />
      <UButton
        v-if="mode !== 'full'" size="xs" color="neutral" variant="ghost" :icon="large ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" :aria-label="t(large ? 'viewer.restore' : 'viewer.expand')"
        :title="t(large ? 'viewer.restore' : 'viewer.expand')" data-viewer-large @click="large = !large"
      />
      <UButton size="sm" color="neutral" variant="soft" icon="i-lucide-x" :title="t('viewer.close')" class="shrink-0" data-viewer-close @click="viewer.close()">{{ t('viewer.close') }}</UButton>
    </header>
    <div class="m-console min-h-0 flex-1 overscroll-contain" :class="target.kind === 'explorer' ? 'overflow-hidden' : 'overflow-auto'" data-viewer-scroll>
      <ViewerSteps v-if="target.kind === 'steps'" :key="target.chat + (target.message ?? '')" ref="stepsView" :steps="steps" :focus="target.focus" :detail-of="detailOf" :open-link="openLink" />
      <template v-else-if="target.kind === 'run'">
        <p v-if="run === undefined" class="m-quiet p-3">{{ t('loading') }}</p>
        <p v-else-if="run === null" class="m-quiet p-3" data-viewer-none>{{ t('viewer.noDetails') }}</p>
        <template v-else>
          <button v-if="opensChats && chatOfRun !== null && chatOfRun !== here" type="button" class="m-system m-press px-3 pt-3" data-viewer-chat @click="emit('open', chatOfRun)">{{ t('viewer.toChat') }}</button>
          <ViewerSteps :key="'run' + String(target.run)" ref="stepsView" :steps="runSteps" :focus="runFocus" :detail-of="detailOf" :open-link="openLink" />
        </template>
      </template>
      <div v-else-if="target.kind === 'code'" class="p-3"><CodeBlock :text="target.text" :lang="target.lang" :limit="Infinity" /></div>
      <div v-else-if="target.kind === 'diff'" class="p-3"><DiffBlock :file="target.file" :limit="Infinity" /></div>
      <ViewerSkill v-else-if="target.kind === 'skill'" :key="String(target.project) + target.name" :session="session" :project="target.project" :name="target.name" :open-link="openLink" />
      <BrowserTabsList v-else-if="target.kind === 'tab'" :key="target.context + target.tab" class="p-3" :session="session" :context="target.context" :start="target.tab" :download="download" />
      <ExplorerColumn v-else-if="target.kind === 'explorer'" :key="target.context" :session="session" :context="target.context" :wanted="target.wanted" :images="images" :download="download" />
      <ViewerFile v-else-if="images !== undefined" :chat="target.chat" :file="target.file" :images="images" />
    </div>
  </aside>
</template>
