<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useAttachments } from '../app/attachments.js';
import { useMenu } from '../app/context-menu.js';
import { activateInput, liveText } from '../app/type-focus.js';
import type { Drafts } from '../app/drafts.js';
import { useFileDrop } from '../app/drop.js';
import { insertText, useTextDrop } from '../app/text-drop.js';
import { ownMessage, useChatInfo, useCommands, useFeed } from '../app/feed.js';
import { useUnsaved } from '../app/guards.js';
import { historyWalker, type InputHistory } from '../app/history.js';
import { mayCarrySecret } from '../protocol/manage.js';
import { isAudio, type Images } from '../app/images.js';
import ContextSelect from '../chat/ContextSelect.vue';
import ModelMenu from '../chat/ModelMenu.vue';
import VoiceMessage from '../chat/VoiceMessage.vue';
import { AGENT_NAME, type Session } from '../app/session.js';
import { projectName } from '../app/sidebar.js';
import MessageText from '../components/MessageText.js';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';
import type { ChatMessage } from '../protocol/index.js';
import { own, type Step } from '../state/index.js';
import { fill } from '../chat/words.js';
import './words.js';

// One chat as a terminal session: what the person typed after a prompt, the answer as text, the steps of a turn as
// lines `● tool(target)` with their outcome, long output folded, buttons of a card in the line; a status line (project,
// model and effort, the fill of the context, spending, the state of the turn — what the agent shows this member); an
// input with the history of what was typed on the arrows, commands after "/", Esc stopping the turn. The feed is the
// same virtual list as in the chat view.
// spec: brief/client-app.md#вид-консоль (main repository) — вид «консоль»
// ref: references/hermes-agent/ui-tui/src/lib/text.ts@e96221fa:L170-L207 — строка инструмента `Имя(цель)` и итог ✓/✗; отступление: цель — заголовок шага с сервера, без времени
// ref: references/hermes-agent/ui-tui/src/components/appChrome.tsx@e96221fa:L212-L230 — полоса контекста с порогами 50, 80, 95 %
const props = defineProps<{
  session: Session;
  chat: string;
  /** a group chat or a place: names of people are shown */
  group: boolean;
  canWrite: boolean;
  /** buttons of cards work in the member's own chat only */
  buttons: boolean;
  openLink: (url: string) => void;
  resolveImage: (src: string) => string | null;
  /** the sounds of the chat (voice messages); without it a sound is named only */
  images?: Images;
  drafts: Drafts;
  history: InputHistory;
  /** the size of this console in percent, the member's own for the pane */
  zoom?: number;
}>();
/** `zoom` — back to the usual size */
const emit = defineEmits<{ zoom: [] }>();

/** steps beyond this fold into one line */
const STEPS_SHOWN = 3;
/** lines of an answer beyond this fold */
const LINES_SHOWN = 40;
const GUESS = 64;

const feed = useFeed({ session: props.session, chat: () => props.chat, guess: GUESS });
const { agent, conversation, draft, sends, messages, list, rows, before, after, measure, stepsOf, onScroll } = feed;
const me = computed(() => agent.value.member?.id ?? null);
const online = computed(() => agent.value.connection === 'online');
const status = computed(() => (draft.value !== null ? 'working' : conversation.value.status));
const { info, reload: reloadInfo } = useChatInfo(props.session, () => props.chat, () => status.value);
const item = computed(() => own(agent.value.chats, props.chat) ?? null);
const project = computed(() => item.value?.project ?? info.value?.project ?? null);
const fillOf = computed(() => {
  const c = info.value?.context ?? null;
  return c === null ? null : Math.min(100, Math.round((c.used / c.limit) * 100));
});
const fillColor = computed(() => (fillOf.value === null ? '' : fillOf.value >= 95 ? 'text-error' : fillOf.value >= 80 ? 'text-warning' : fillOf.value >= 50 ? 'text-primary' : 'text-success'));
const fillBar = computed(() => {
  const n = fillOf.value === null ? 0 : Math.round(fillOf.value / 10);
  return '▮'.repeat(n) + '▯'.repeat(10 - n);
});

const text = ref(props.drafts.get(props.chat));
// files of the next message: dropped on the pane, pasted into the input; they go with the text on Enter
const attachments = useAttachments({ canAttach: () => props.canWrite && props.session.canAttach, max: () => agent.value.limits?.files ?? 10 });
const { files, problem } = attachments;
const sending = ref(false);
const drop = useFileDrop({ enabled: () => props.canWrite && props.session.canAttach, onFiles: (list) => attachments.take(list) });
onUnmounted(() => drop.stop());
const opened = ref(new Set<string>());
const walker = historyWalker(() => props.history.of(props.chat));
const { suggestions, chosen, choose, key: suggestKey, enter: suggestEnter } = useCommands(props.session, text);

watch(() => props.chat, (chat, before) => {
  props.drafts.set(before, text.value);
  text.value = props.drafts.get(chat);
  attachments.clear();
  walker.reset();
  props.session.close(before);
  void props.session.open(chat);
});
// the pane reads its chat itself: a console opened first (without the chat view) has its history too
onMounted(() => void props.session.open(props.chat));
onUnmounted(() => props.session.close(props.chat));
watch(text, (v) => props.drafts.set(props.chat, v));
// a text with a secret is not kept as a draft: closing now loses it
useUnsaved(() => sending.value || files.value.length > 0 || (text.value.trim() !== '' && mayCarrySecret(text.value)));

const mine = (m: ChatMessage): boolean => ownMessage(m, me.value, props.group);
const lines = (s: string): number => s.split('\n').length;
const folded = (m: ChatMessage): string => (opened.value.has(m.id) || lines(m.text) <= LINES_SHOWN ? m.text : m.text.split('\n').slice(0, LINES_SHOWN).join('\n'));
const mark = (s: Step): string => (s.state === 'running' ? '○' : s.state === 'done' ? '✓' : '✗');
const markColor = (s: Step): string => (s.state === 'failed' ? 'text-error' : s.state === 'done' ? 'text-success' : 'text-primary');

/** The number of a button counted through all the rows of a card. */
const number = (rows: { text: string }[][], r: number, j: number): number => rows.slice(0, r).reduce((n, row) => n + row.length, 0) + j + 1;

function toggle(id: string): void {
  const next = new Set(opened.value);
  if (!next.delete(id)) {
    next.add(id);
  }
  opened.value = next;
}

async function send(): Promise<void> {
  const body = text.value;
  const withFiles = files.value.length > 0;
  if ((body.trim() === '' && !withFiles) || sending.value || (withFiles && !online.value)) {
    return;
  }
  const chat = props.chat;
  sending.value = withFiles;
  const sent = await (withFiles ? props.session.send(chat, body, { files: files.value }) : props.session.send(chat, body));
  sending.value = false;
  if (sent !== true) {
    return;
  }
  if (body.trim() !== '') {
    props.history.add(chat, body);
  }
  if (props.chat !== chat) {
    // the pane moved to another chat while the files went: the draft of the sent chat goes
    props.drafts.set(chat, '');
    return;
  }
  text.value = '';
  attachments.clear();
  walker.reset();
}

const root = ref<HTMLElement | null>(null);
const input = ref<HTMLTextAreaElement | null>(null);

/** the longest message, when the server has not told its own */
const MAX_TEXT = 65_536;
/** Puts text into the input where its caret is: what was dragged here; nothing is sent. */
function put(dropped: string): void {
  const el = input.value;
  const at = el === null ? null : { start: el.selectionStart, end: el.selectionEnd };
  const next = insertText(text.value, dropped, at, agent.value.limits?.text ?? MAX_TEXT);
  text.value = next.value;
  void nextTick(() => {
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(next.caret, next.caret);
  });
}
// text dragged onto the pane — a selection of another console, of this feed, of any program — goes into the input
// spec: brief/client-app.md#вид-консоль (main repository) — перетаскивание текста в поле ввода
const textDrop = useTextDrop({ enabled: () => props.canWrite, input: () => input.value, onText: put });
function onDragOver(e: DragEvent): void {
  if (!textDrop.on.dragover(e)) {
    drop.on.dragover(e);
  }
}
function onDrop(e: DragEvent): void {
  if (!textDrop.on.drop(e)) {
    drop.on.drop(e);
  }
}

/** Puts text into the input as a quote (`> ` before each line), after what is typed there. */
function quote(body: string): void {
  const quoted = body.split('\n').map(l => '> ' + l).join('\n') + '\n';
  text.value = text.value.trim() === '' ? quoted : text.value.replace(/\n*$/, '\n') + quoted;
  input.value?.focus();
}

// a click anywhere in the pane makes its input the one typing goes to; a click on the feed that selected nothing puts the
// caret there at once, so the person clicks the console and types
// spec: brief/client-app.md#вид-консоль (main repository) — щелчок по консоли и сразу ввод
let release: (() => void) | null = null;
function activate(): void {
  if (!props.canWrite) {
    return;
  }
  release?.();
  release = activateInput({
    insert: (s) => {
      text.value += s;
    },
    live: () => {
      const chat = props.chat;
      return liveText(
        () => (props.chat === chat ? text.value : props.drafts.get(chat)),
        (v) => {
          if (props.chat === chat) {
            text.value = v;
          } else {
            props.drafts.set(chat, v);
          }
        },
      );
    },
    focus: () => {
      const el = input.value;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(el.value.length, el.value.length);
    },
  });
}
function onFeedClick(): void {
  if ((window.getSelection()?.toString() ?? '') === '') {
    input.value?.focus({ preventScroll: true });
  }
}
onUnmounted(() => release?.());
defineExpose({ focus: () => {
  activate();
  input.value?.focus({ preventScroll: true });
} });

// the right button on a line: copy the message, quote the selection (or the message) into the input
useMenu(root, (target) => {
  const m = target.message === null ? undefined : messages.value.find(x => x.id === target.message!.id);
  if (m === undefined) {
    return [];
  }
  const part = target.message!.selected ? target.message!.text : m.text;
  return [[
    ...(m.text !== '' ? [{ label: t('menu.copyMessage'), icon: 'i-lucide-copy', run: () => void copyText(m.text) }] : []),
    ...(props.canWrite && part !== '' ? [{ label: t('menu.quoteInput'), icon: 'i-lucide-quote', run: () => quote(part) }] : []),
  ]];
});

function onPaste(e: ClipboardEvent): void {
  const pasted = e.clipboardData?.files;
  if (pasted !== undefined && pasted.length > 0 && props.session.canAttach) {
    e.preventDefault();
    attachments.take(pasted);
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.isComposing) {
    return;
  }
  const area = e.target as HTMLTextAreaElement;
  // walking the history goes on even when an entry looks like a command
  if (!walker.walking() && suggestKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!suggestEnter()) {
      void send();
    }
  } else if (e.key === 'Escape') {
    if (status.value === 'working') {
      void props.session.stopRun(props.chat);
    }
  } else if (e.code === 'KeyC' && e.ctrlKey && !e.altKey && area.selectionStart === area.selectionEnd) {
    // as in a terminal: Ctrl+C with nothing selected drops what was being typed
    text.value = '';
    walker.reset();
  } else if ((e.key === 'ArrowUp' && !area.value.slice(0, area.selectionStart).includes('\n'))
    || (e.key === 'ArrowDown' && !area.value.slice(area.selectionEnd).includes('\n'))) {
    // on the first (last) line the arrows walk the history, as in a shell
    const next = walker.step(e.key === 'ArrowUp' ? 'up' : 'down', text.value);
    if (next !== null) {
      e.preventDefault();
      text.value = next;
    }
  }
}
</script>

<template>
  <div
    ref="root"
    class="m-console relative flex h-full min-h-0 flex-col font-mono text-sm"
    :data-console="chat"
    :data-zoom="(zoom ?? 100) === 100 ? undefined : zoom"
    :style="(zoom ?? 100) === 100 ? undefined : { zoom: String((zoom ?? 100) / 100) }"
    @pointerdown="activate"
    @focusin="activate"
    @dragenter="drop.on.dragenter"
    @dragover="onDragOver"
    @dragleave="drop.on.dragleave"
    @drop="onDrop"
  >
    <div v-if="drop.dragging.value" class="pointer-events-none absolute inset-1 z-30 flex items-center justify-center rounded border-2 border-dashed border-primary bg-default/80 text-sm" data-drop-zone>{{ t('dropHere') }}</div>
    <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-3 py-2" data-console-feed @scroll.passive="onScroll" @click="onFeedClick">
      <p v-if="typeof conversation.older === 'number'" class="mb-2 text-xs text-dimmed">…</p>
      <p v-if="conversation.older !== undefined && messages.length === 0 && draft === null" class="text-dimmed">{{ t('noMessages') }}</p>
      <div :style="{ height: before + 'px' }" aria-hidden="true" />
      <div v-for="row in rows" :key="String(row.key)" :ref="measure" :data-index="row.index" class="pb-2" :data-message-id="messages[row.index]!.id" data-console-line>
        <template v-for="m in [messages[row.index]!]" :key="m.id">
          <div v-if="m.author === 'person'" class="flex gap-2 whitespace-pre-wrap break-words" :class="mine(m) ? 'text-highlighted' : 'text-default'">
            <span class="shrink-0 text-primary">›</span>
            <span class="min-w-0"><span v-if="!mine(m)" class="text-dimmed">{{ m.name }}: </span>{{ m.text }}</span>
          </div>
          <div v-else>
            <template v-if="stepsOf.get(m.id) !== undefined">
              <details v-if="stepsOf.get(m.id)!.length > STEPS_SHOWN" class="text-muted" data-console-steps>
                <summary class="cursor-pointer select-none">● {{ fill('console.steps', { n: stepsOf.get(m.id)!.length }) }}</summary>
                <p v-for="s in stepsOf.get(m.id)" :key="s.id" class="truncate ps-4">● {{ s.title }} <span :class="markColor(s)">{{ mark(s) }}</span></p>
              </details>
              <template v-else>
                <p v-for="s in stepsOf.get(m.id)" :key="s.id" class="truncate text-muted" data-console-step>● {{ s.title }} <span :class="markColor(s)">{{ mark(s) }}</span></p>
              </template>
            </template>
            <p v-if="group && m.name !== '' && m.name !== AGENT_NAME" class="text-xs text-dimmed">{{ m.name }}</p>
            <MessageText :text="folded(m)" :open-link="openLink" :resolve-image="resolveImage" class="m-console-answer" />
            <button v-if="lines(m.text) > LINES_SHOWN" type="button" class="text-xs text-primary hover:underline" data-console-more @click="toggle(m.id)">
              {{ opened.has(m.id) ? t('console.less') : fill('console.more', { n: lines(m.text) }) }}
            </button>
            <template v-for="f in m.files" :key="f.name">
              <VoiceMessage v-if="images !== undefined && isAudio(f)" :chat="chat" :file="f" :images="images" class="my-1" />
              <p v-else class="text-muted">📎 {{ f.name }}</p>
            </template>
            <div v-if="buttons && m.buttons.length > 0" class="mt-1 flex flex-wrap gap-1">
              <template v-for="(line, r) in m.buttons" :key="r">
                <UButton v-for="(b, j) in line" :key="j" size="xs" color="secondary" variant="outline" :disabled="!online" @click="session.press(m.id, b.data)">[{{ number(m.buttons, r, j) }}] {{ b.text }}</UButton>
              </template>
            </div>
          </div>
        </template>
      </div>
      <div :style="{ height: after + 'px' }" aria-hidden="true" />
      <div v-if="draft !== null" class="pb-2" data-console-draft>
        <p v-for="s in draft.steps.slice(-STEPS_SHOWN)" :key="s.id" class="truncate text-muted">● {{ s.title }} <span :class="markColor(s)">{{ mark(s) }}</span></p>
        <MessageText v-if="draft.text !== ''" :text="draft.text" streaming :open-link="openLink" :resolve-image="resolveImage" class="m-console-answer" />
        <p v-else class="text-dimmed">{{ t('working') }}</p>
      </div>
      <div v-for="p in sends" :key="p.clientId" class="flex gap-2 pb-2 whitespace-pre-wrap break-words" :class="p.status === 'sending' ? 'opacity-60' : ''" data-console-pending>
        <span class="shrink-0 text-primary">›</span>
        <span class="min-w-0">{{ p.text }}
          <template v-if="p.status === 'sending' && !online"> <span class="text-dimmed" data-queued>— {{ t('queued') }}</span></template>
          <template v-if="p.status === 'failed'"> <span class="text-error">— {{ t('console.notSent') }}</span>
            <button type="button" class="text-primary hover:underline" @click="session.retry(p.clientId)">[{{ t('retry') }}]</button>
          </template>
        </span>
      </div>
    </div>
    <div class="flex shrink-0 flex-wrap items-center gap-x-3 border-t border-default px-3 py-0.5 text-xs text-muted" data-console-status>
      <!-- the mark of the context stands for the project: its name is written only where the server tells no context -->
      <span v-if="project !== null && !(session.has('context') && info?.conversationContext != null)" class="truncate">{{ projectName(agent, project) }}</span>
      <ContextSelect :session="session" :chat="chat" :info="info" :expected="item?.project == null ? 'personal' : 'project:' + item.project" @changed="reloadInfo" />
      <span v-if="info?.model" class="inline-flex min-w-0 truncate" data-console-model>
        <ModelMenu :session="session" :chat="chat" :info="info" @changed="reloadInfo">
          <UIcon v-if="info.choice !== null && info.choice.model === null" name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" :title="t('model.auto')" data-auto /><span class="truncate">{{ info.model }}<template v-if="info.effort"> ({{ info.effort }})</template></span>
        </ModelMenu>
      </span>
      <span v-if="fillOf !== null" :class="fillColor" :title="t('console.context')" data-console-context>{{ fillBar }} {{ fillOf }}%</span>
      <span v-if="info?.usage" data-console-usage>{{ info.usage }}</span>
      <button v-if="(zoom ?? 100) !== 100" type="button" class="hover:text-default" :title="t('console.zoomReset')" data-console-zoom @click="emit('zoom')">{{ zoom }}%</button>
      <span class="ms-auto" :class="status === 'working' ? 'text-primary' : ''" data-console-state>● {{ t('status.' + (status === 'working' || status === 'waiting' ? status : 'idle')) }}</span>
    </div>
    <div v-if="canWrite && (files.length > 0 || problem !== '')" class="flex shrink-0 flex-wrap items-center gap-x-3 border-t border-default px-3 py-1 text-xs" data-console-files>
      <span v-for="(f, i) in files" :key="i" class="flex max-w-full items-center gap-1 text-muted">
        <span class="truncate">📎 {{ f.name }}</span>
        <button type="button" class="text-dimmed hover:text-default" :aria-label="fill('removeFile', { name: f.name })" @click="attachments.remove(i)">×</button>
      </span>
      <span v-if="problem !== ''" class="text-error" data-problem>{{ problem }}</span>
    </div>
    <div v-if="canWrite" class="relative flex shrink-0 items-start gap-2 border-t border-default px-3 py-2">
      <ul v-if="suggestions.length > 0" class="absolute bottom-full start-3 end-3 z-20 mb-1 overflow-hidden rounded border border-default bg-default shadow" role="listbox" :aria-label="t('commands')">
        <li v-for="(c, i) in suggestions" :key="c.name" role="option" :aria-selected="i === chosen" class="cursor-pointer px-2 py-0.5" :class="i === chosen ? 'bg-elevated' : ''" @mousedown.prevent="choose(c)">
          {{ c.name }}<span v-if="c.args !== ''" class="text-muted"> {{ c.args }}</span><span v-if="c.about !== ''" class="ms-2 text-xs text-muted">{{ c.about }}</span>
        </li>
      </ul>
      <span class="pt-0.5 text-primary">❯</span>
      <textarea
        ref="input"
        v-model="text"
        rows="1"
        class="m-console-input min-h-6 flex-1 resize-none bg-transparent outline-none"
        :aria-label="t('write')"
        data-console-input
        @keydown="onKey"
        @paste="onPaste"
      />
    </div>
    <p v-else class="shrink-0 border-t border-default px-3 py-2 text-xs text-muted">{{ t('readOnly') }}</p>
  </div>
</template>
