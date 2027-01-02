<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import UploadProgress from '../chat/UploadProgress.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useAttachments } from '../app/attachments.js';
import { useMenu } from '../app/context-menu.js';
import { activateInput, liveText } from '../app/type-focus.js';
import type { Drafts } from '../app/drafts.js';
import { useFileDrop } from '../app/drop.js';
import { insertText, useTextDrop } from '../app/text-drop.js';
import { useChatSettings } from '../app/chat-settings.js';
import { useNextMessage } from '../app/next-message.js';
import TurnWord from '../components/TurnWord.vue';
import { ownMessage, useChatInfo, useCommands, useFeed } from '../app/feed.js';
import { useUnsaved } from '../app/guards.js';
import { historyWalker, type InputHistory } from '../app/history.js';
import { mayCarrySecret } from '../protocol/manage.js';
import type { Images } from '../app/images.js';
import ContextSelect from '../chat/ContextSelect.vue';
import ModelMenu from '../chat/ModelMenu.vue';
import type { Session } from '../app/session.js';
import { partTarget, stepsTarget, type Viewer } from '../app/viewer.js';
import { projectName } from '../app/sidebar.js';
import MessageText from '../components/MessageText.js';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import { isThought, own, turnGoing, turnStatus, type Step } from '../state/index.js';
import { fill } from '../chat/words.js';
import ConsoleMessage from './ConsoleMessage.vue';
import ConversationBar from '../chat/ConversationBar.vue';
import { useConversation } from '../app/conversation.js';
import ConsoleSteps from './ConsoleSteps.vue';
import ActionButton, { type InputAction } from '../components/ActionButton.vue';
import CameraCapture from '../chat/CameraCapture.vue';
import { useRecall } from '../app/recall.js';
import { canCapture } from '../app/camera.js';
import { canRecord, createRecorder, type Recording } from '../app/recorder.js';
import { conversationOptions, useSettings, type ConsoleAction } from '../settings/index.js';
import { partsGoing, shortCount, spendText, spentOf, stepRows, type OpenPart } from './steps.js';
import './words.js';

// One chat as a terminal session in the manner of Claude Code: the feed of messages (ConsoleMessage) on black, the
// state of the turn over the input, the input between two lines with the history of what was typed on the arrows and
// commands after "/", under it a status line (project, model and effort, the fill of the context, spending — what the
// agent shows this member). Esc stops the turn, Ctrl+O opens the last folded steps, a number answers the card that
// waits. The feed is the same virtual list as in the chat view.
// spec: brief/client-app.md#вид-консоль (main repository) — вид «консоль»
// ref: references/hermes-agent/ui-tui/src/components/appChrome.tsx@e96221fa:L212-L230 — полоса контекста с порогами 50, 80, 95 %
const props = defineProps<{
  session: Session;
  chat: string;
  /** a group chat or a place: names of people are shown */
  group: boolean;
  canWrite: boolean;
  /** buttons of cards work in a chat the member reads alone */
  buttons: boolean;
  openLink: (url: string) => void;
  resolveImage: (src: string) => string | null;
  /** the sounds of the chat (voice messages); without it a sound is named only */
  images?: Images;
  /** where a step, a file and the rest of an output open */
  viewer?: Viewer | undefined;
  /** saves a file of the chat; without it a file is named only */
  download?: ((chat: string, file: FileRef) => void) | null | undefined;
  drafts: Drafts;
  history: InputHistory;
  /** the panel of the tiling the pane stands in; without it the pane is in sight while it is mounted */
  panel?: { isVisible: boolean; onDidVisibilityChange: (told: (e: { isVisible: boolean }) => void) => { dispose: () => void } } | undefined;
  /** the size of this console in percent, the member's own for the pane */
  zoom?: number;
}>();

const GUESS = 64;

const feed = useFeed({ session: props.session, chat: () => props.chat, guess: GUESS });
const { agent, conversation, draft, tail, under, sends, messages, list, away, missed, rows, before, after, measure, stepsOf, byId, toLatest, onScroll } = feed;
const me = computed(() => agent.value.member?.id ?? null);
const online = computed(() => agent.value.connection === 'online');
const status = computed(() => turnStatus(conversation.value));
/** a turn that waits for a decision goes on: it is stopped and followed as any other */
const going = computed(() => turnGoing(conversation.value));
const { info, reload: reloadInfo } = useChatInfo(props.session, () => props.chat, () => going.value);
const chatSettings = useChatSettings(props.session, () => props.chat, () => going.value);
const item = computed(() => own(agent.value.chats, props.chat) ?? null);
/** a run of a place of a messenger is stopped there, not from the app */
const stops = computed(() => item.value?.kind !== 'place');
const project = computed(() => item.value?.project ?? info.value?.project ?? null);
const fillOf = computed(() => {
  const c = info.value?.context ?? null;
  return c === null ? null : Math.min(100, Math.round((c.used / c.limit) * 100));
});
// spec: brief/client-app.md#сведения-для-шапки-чата (main repository) — the base is the threshold of the compaction
// ref: references/kimi-code/apps/kimi-code/src/tui/components/chrome/footer.ts@a6ac07d:L157-L163 (formatContextStatus) — the
//      numbers beside the percent; there the base is the window of the model
const fillHint = computed(() => {
  const c = info.value?.context ?? null;
  return c === null ? '' : fill('console.contextHint', { used: exact(c.used), limit: exact(c.limit), percent: Math.round((c.used / c.limit) * 100) });
});
/** the spend of the conversation; an older agent tells only the spend of the day */
const spend = computed(() => {
  const of = info.value?.spend;
  if (of === undefined) {
    return info.value?.usage ? { text: info.value.usage, hint: t('console.dayHint') } : null;
  }
  const text = of === null ? '' : spendText(of.usd);
  return text === '' ? null : { text, hint: t('console.spendHint') + (of!.unknown > 0 ? ' ' + fill('console.spendUnknown', { n: of!.unknown }) : '') };
});
const fillColor = computed(() => (fillOf.value === null ? '' : fillOf.value >= 95 ? 'text-error' : fillOf.value >= 80 ? 'text-warning' : fillOf.value >= 50 ? 'text-primary' : 'text-success'));
const fillBar = computed(() => {
  const n = fillOf.value === null ? 0 : Math.round(fillOf.value / 10);
  return '▮'.repeat(n) + '▯'.repeat(10 - n);
});

const text = ref(props.drafts.get(props.chat));
// files of the next message: dropped on the pane, pasted into the input; they go with the text on Enter
const attachments = useAttachments({ canAttach: () => props.canWrite && props.session.canAttach, max: () => agent.value.limits?.files ?? 10, maxSize: () => props.session.maxUpload.value });
const { files, problem } = attachments;
const sending = ref(false);
// spec: brief/client-app.md#отзыв-сообщения (main repository)
const recall = useRecall({ session: props.session, chat: () => props.chat, text, attachments, drafts: props.drafts, group: () => props.group, enabled: () => props.canWrite, working: () => going.value === 'working' });
const settings = useSettings();
// spec: brief/client-app.md#живой-разговор (main repository) — a live conversation from the console as from the chat
const talk = useConversation(props.session, () => props.chat, { options: () => conversationOptions(settings) });
// the action button of the input: a live conversation, a voice message, a file, a shot of the camera — what the
// person chose for it; with files chosen only what adds a file is offered
// spec: brief/client-app.md#кнопка-действия-у-поля-ввода (main repository)
const recorder = createRecorder((r) => void sendVoice(r));
const recording = computed(() => recorder.state.value === 'recording' || recorder.state.value === 'asking');
const recordClock = computed(() => `${Math.floor(recorder.seconds.value / 60)}:${String(recorder.seconds.value % 60).padStart(2, '0')}`);
const canCamera = canCapture();
const shooting = ref(false);
const picker = ref<HTMLInputElement | null>(null);
async function record(): Promise<void> {
  problem.value = '';
  await recorder.start();
  if (recorder.state.value === 'failed') {
    problem.value = t('voice.' + recorder.error.value);
  }
}
/** Sends the recorded voice as a file of a message of its own, marked as a voice. */
async function sendVoice(r: Recording | null): Promise<void> {
  if (r === null) {
    return;
  }
  sending.value = true;
  await props.session.send(props.chat, '', { files: [{ name: r.name, size: r.blob.size, type: r.type, blob: r.blob, voice: { duration: r.duration } }] });
  sending.value = false;
}
function onPick(e: Event): void {
  attachments.take((e.target as HTMLInputElement).files);
  (e.target as HTMLInputElement).value = '';
}
const actions = computed<InputAction[]>(() => {
  const attach = props.session.canAttach;
  const bare = files.value.length === 0;
  return [
    ...(bare && talk.available.value ? [{ id: 'talk', icon: 'i-lucide-audio-waveform', label: t('conversation.start'), mark: 'data-conversation-start', run: () => void talk.start() }] : []),
    ...(bare && attach && props.session.has('voice') && canRecord() ? [{ id: 'voice', icon: 'i-lucide-mic', label: t('voice.record'), mark: 'data-voice-record', run: () => void record() }] : []),
    ...(attach ? [{ id: 'file', icon: 'i-lucide-paperclip', label: t('attach'), mark: 'data-attach', run: () => picker.value?.click() }] : []),
    ...(attach && canCamera ? [{ id: 'camera', icon: 'i-lucide-camera', label: t('camera'), mark: 'data-camera-open', run: () => void (shooting.value = true) }] : []),
  ];
});
onUnmounted(() => recorder.cancel());
const drop = useFileDrop({ chat: () => props.chat, enabled: () => props.canWrite && props.session.canAttach, onFiles: (list) => attachments.take(list) });
onUnmounted(() => drop.stop());
// what is opened in each message (folded steps, long text, files), kept here: a line scrolled away comes back as it was
const opened = ref<Record<string, ReadonlySet<string>>>({});
const NONE: ReadonlySet<string> = new Set();
/** what is opened of the steps: one set, so a step that moves from the tail to its message stays as it was */
const STEPS = 'steps';
const detailOf = (step: number) => props.session.stepDetail(props.chat, step);
// the turn that goes on: its time and its step, and for who sees the spend what the models wrote and what it took
// spec: brief/client-app.md#токены-хода (main repository)
const now = ref(Date.now());
const clock = setInterval(() => {
  now.value = Date.now();
}, 1000);
onUnmounted(() => clearInterval(clock));
const exact = (n: number): string => n.toLocaleString('en').replaceAll(',', ' ');
const turn = computed(() => {
  const told = info.value?.turn ?? null;
  const step = told?.steps ?? tail.value.filter(s => !isThought(s)).length;
  return [
    ...(conversation.value.since === null ? [] : [spentOf(now.value - conversation.value.since)]),
    ...(step === 0 ? [] : [fill('console.turnStep', { n: step })]),
    // nothing is counted before the first answer of the model
    ...(told?.written ? [fill('console.written', { n: shortCount(told.written) })] : []),
    ...(told === null || told.tokens === 0 ? [] : [told.written === undefined ? fill('console.tokens', { n: exact(told.tokens) }) : fill('console.spent', { n: shortCount(told.tokens) })]),
  ];
});
const turnHint = computed(() => {
  const told = info.value?.turn ?? null;
  return told?.written === undefined || told.tokens === 0 ? undefined : fill('console.turnHint', { written: exact(told.written), spent: exact(told.tokens) });
});
const openedOf = (id: string): ReadonlySet<string> => (Object.hasOwn(opened.value, id) ? opened.value[id]! : NONE);
const openSteps = (message: string | null, steps: Step[], focus: string): void => props.viewer?.open(stepsTarget(props.session, props.chat, message, steps, focus));
const openPart = (part: OpenPart): void => props.viewer?.open(partTarget(props.chat, part));
const walker = historyWalker(() => props.history.of(props.chat));
const { suggestions, chosen, choose, key: suggestKey, enter: suggestEnter } = useCommands(props.session, text);
// spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
const next = useNextMessage({ session: props.session, chat: () => props.chat, text, status: () => going.value, enabled: () => props.canWrite && settings.state.nextMessage !== 'off', model: () => (settings.state.nextMessage === 'on' ? null : settings.state.nextMessage) });

watch(() => props.chat, (chat, before) => {
  props.drafts.set(before, text.value);
  text.value = props.drafts.get(chat);
  attachments.clear();
  walker.reset();
  opened.value = {};
  picked.value = null;
  recorder.cancel();
  props.session.close(before);
  void props.session.open(chat);
});
// the pane reads its chat itself: a console opened first (without the chat view) has its history too
onMounted(() => void props.session.open(props.chat));
onUnmounted(() => props.session.close(props.chat));
// every pane stays mounted, also behind another tab: only the one in sight is read
// spec: brief/client-app.md#уведомления-и-отметки (main repository)
let sight: { dispose: () => void } | null = null;
onMounted(() => {
  if (props.panel !== undefined) {
    props.session.look(props.chat, props.panel.isVisible);
    sight = props.panel.onDidVisibilityChange(e => props.session.look(props.chat, e.isVisible));
  }
});
onUnmounted(() => sight?.dispose());
watch(text, (v) => props.drafts.set(props.chat, v));
// a text with a secret is not kept as a draft: closing now loses it
useUnsaved(() => sending.value || files.value.length > 0 || recorder.state.value === 'recording' || (text.value.trim() !== '' && mayCarrySecret(text.value)));

const mine = (m: ChatMessage): boolean => ownMessage(m, me.value, props.group);

function toggle(id: string, key: string): void {
  const next = new Set(openedOf(id));
  if (!next.delete(key)) {
    next.add(key);
  }
  opened.value = { ...opened.value, [id]: next };
}

/** Opens the subagent that works, when it is one; else opens or folds the last folded steps of the feed, as Ctrl+O does in a terminal agent. */
function toggleLast(): void {
  const parts = partsGoing([...[...stepsOf.value.values()].flat(), ...tail.value]);
  if (parts.length === 1 && props.viewer !== undefined) {
    openPart(parts[0]!);
    return;
  }
  const fold = (steps: Step[], live: boolean): boolean => {
    const last = stepRows(steps, live).filter(r => r.kind === 'fold').at(-1);
    if (last?.kind === 'fold') {
      toggle(STEPS, last.id);
      return true;
    }
    return false;
  };
  if (fold(tail.value, going.value === 'working')) {
    return;
  }
  for (const m of [...messages.value].reverse()) {
    const steps = stepsOf.value.get(m.id);
    if (steps !== undefined && fold(steps, false)) {
      return;
    }
  }
}

// a card that waits at the end of the chat is answered by the number of a choice and Enter. The number alone only
// marks the choice: a message that begins with a digit must not allow what cannot be taken back.
// spec: brief/client-app.md#карточки-подтверждений-в-консоли (main repository)
const picked = ref<number | null>(null);
const choices = computed(() => {
  const last = messages.value.at(-1);
  return props.buttons && online.value && last !== undefined && draft.value === null ? last.buttons.flat() : [];
});
// another card, or the same one edited: the mark was for what it said before
watch(() => [messages.value.at(-1)?.id, messages.value.at(-1)?.text, ...choices.value.flatMap(b => [b.text, b.data])].join('\n'), () => {
  picked.value = null;
}, { flush: 'sync' });
/** A key while the input is empty and a card waits; true — it was the card's. */
function cardKey(e: KeyboardEvent): boolean {
  if (text.value !== '' || choices.value.length === 0 || e.ctrlKey || e.altKey || e.metaKey) {
    return false;
  }
  const digit = /^[0-9]$/.test(e.key) ? e.key : null;
  if (picked.value === null) {
    const n = Number(digit ?? 0);
    if (n < 1 || n > choices.value.length) {
      return false;
    }
    picked.value = n;
    return true;
  }
  const typed = String(picked.value);
  if (e.key === 'Enter') {
    void props.session.press(props.chat, messages.value.at(-1)!.id, choices.value[picked.value - 1]!.data);
    picked.value = null;
    return true;
  }
  if (e.key === 'Escape' || e.key === 'Backspace') {
    picked.value = null;
    return true;
  }
  if (digit !== null && Number(typed + digit) <= choices.value.length) {
    picked.value = Number(typed + digit);
    return true;
  }
  if (e.key.length === 1) {
    // the number was the beginning of a message
    picked.value = null;
    text.value = typed + e.key;
    return true;
  }
  return false;
}

async function send(): Promise<void> {
  const body = text.value;
  const withFiles = files.value.length > 0;
  if ((body.trim() === '' && !withFiles) || sending.value || (withFiles && !online.value)) {
    return;
  }
  const chat = props.chat;
  sending.value = withFiles;
  const sent = await (withFiles || recall.editing.value ? props.session.send(chat, body, { ...(withFiles ? { files: files.value } : {}), ...recall.reply() }) : props.session.send(chat, body));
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
  next.drop();
  recall.done();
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
  const m = target.message === null ? undefined : byId.value.get(target.message.id);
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
  if (cardKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'KeyO') {
    e.preventDefault();
    toggleLast();
    return;
  }
  // walking the history goes on even when an entry looks like a command
  if (!walker.walking() && (suggestKey(e) || next.key(e))) {
    e.preventDefault();
    return;
  }
  if (!walker.walking() && recall.key(e)) {
    e.preventDefault();
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!suggestEnter()) {
      void send();
    }
  } else if (e.key === 'Escape') {
    if (going.value === 'working' && stops.value) {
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
    class="m-console relative flex h-full min-h-0 flex-col"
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
      <p v-if="typeof conversation.older === 'number'" class="mb-2 text-dimmed">…</p>
      <p v-if="conversation.older !== undefined && messages.length === 0 && draft === null && tail.length === 0 && under.length === 0" class="text-dimmed">{{ t('noMessages') }}</p>
      <div :style="{ height: before + 'px' }" aria-hidden="true" />
      <div v-for="row in rows" :key="String(row.key)" :ref="measure" :data-index="row.index" class="pb-[1lh]" :data-message-id="messages[row.index]!.id" data-console-line>
        <template v-for="m in [messages[row.index]!]" :key="m.id">
          <ConsoleMessage
            :message="m" :chat="chat" :mine="mine(m)" :group="group" :steps="stepsOf.get(m.id) ?? []" :replied="m.replyTo === null ? null : byId.get(m.replyTo) ?? null"
            :follows="m.replyTo !== null && messages[row.index - 1]?.id === m.replyTo"
            :detail-of="detailOf" :cards="buttons" :can-press="online" :picked="m.id === messages.at(-1)!.id ? picked : null" :opened="openedOf(m.id)" :opened-steps="openedOf(STEPS)"
            :images="images" :open-link="openLink" :resolve-image="resolveImage" :download="download"
            @toggle="toggle(m.id, $event)" @toggle-step="toggle(STEPS, $event)" @press="session.press(chat, m.id, $event)" @view="viewer?.open({ kind: 'file', chat, file: $event })" @whole="openSteps(m.id, stepsOf.get(m.id) ?? [], $event)" @part="openPart"
          />
        </template>
      </div>
      <div :style="{ height: after + 'px' }" aria-hidden="true" />
      <!-- a turn with no step and no text yet takes no room: the line of the turn below says it runs -->
      <div v-if="!away && (tail.length > 0 || (draft !== null && draft.text !== ''))" class="space-y-1 pb-[1lh]" data-console-draft>
        <ConsoleSteps v-if="tail.length > 0" :steps="tail" :live="going === 'working'" :detail-of="detailOf" :opened="openedOf(STEPS)" :open-link="openLink" :resolve-image="resolveImage" @toggle="toggle(STEPS, $event)" @whole="openSteps(null, tail, $event)" @part="openPart" />
        <div v-if="draft !== null && draft.text !== ''" class="m-line">
          <span class="m-dot">●</span><MessageText :text="draft.text" streaming :open-link="openLink" :resolve-image="resolveImage" class="min-w-0" />
        </div>
      </div>
      <!-- spec: brief/client-app.md#порядок-ленты (main repository) — sent during the turn: under the work until the agent reads it -->
      <template v-if="!away">
        <div
          v-for="u in under" :key="u.message.id" class="m-request mb-[1lh] flex gap-2 px-1 opacity-60" :class="mine(u.message) ? '' : 'm-request-other'"
          :data-message-id="u.message.id" :data-waiting="u.waiting || undefined" data-console-held
        >
          <span class="shrink-0 select-none"><span v-if="u.waiting" :title="t('waiting.hint')" :aria-label="t('waiting.hint')" role="img" data-waiting-mark>◷ </span><span v-if="!mine(u.message)" class="m-strong mr-[1ch]">{{ u.message.name }}</span>›</span>
          <span class="min-w-0">{{ u.message.text }}<span v-if="u.message.files.length > 0" class="m-quiet"> ▤ {{ u.message.files.length }}</span></span>
        </div>
      </template>
      <div v-for="p in sends" :key="p.clientId" class="m-request mb-[1lh] flex gap-2 px-1" :class="p.status === 'sending' ? 'opacity-60' : ''" data-console-pending>
        <span class="shrink-0 select-none">›</span>
        <span class="min-w-0">{{ p.text }}<span v-if="(p.files?.length ?? 0) > 0" class="m-quiet"> ▤ {{ p.files!.length }}</span>
          <template v-if="p.status === 'sending' && !online"> <span class="m-quiet" data-queued>— {{ t('queued') }}</span></template>
          <template v-if="p.status === 'failed'"> <span class="m-failed">— {{ t('console.notSent') }}</span>
            <button type="button" class="m-system m-press" @click.stop="session.retry(p.clientId)">[{{ t('retry') }}]</button>
            <button type="button" class="m-quiet m-press" data-discard @click.stop="session.drop(p.clientId)">[{{ t('discard') }}]</button>
          </template>
        </span>
      </div>
    </div>
    <!-- spec: brief/client-app.md#окно-ленты (main repository) — the end of the chat is pages away -->
    <p v-if="away" class="shrink-0 px-3 pb-1"><button type="button" class="m-system m-press" data-latest @click.stop="toLatest">[↓ {{ t('toLatest') }}<template v-if="missed > 0"> · {{ missed }}</template>]</button></p>
    <p v-if="status === 'working' || status === 'waiting'" class="m-line shrink-0 px-3 pb-1" :class="status === 'working' ? 'm-status' : 'm-system'" data-console-turn>
      <span :class="status === 'working' ? 'm-star' : ''">✻</span>
      <span><TurnWord v-if="status === 'working'" :settings="chatSettings" /><template v-else>{{ t('status.waiting') }}</template> <span v-if="going === 'working' && ((canWrite && stops) || turn.length > 0)" class="m-quiet" :title="turnHint">({{ [...turn, ...(canWrite && stops ? [t('console.escStops')] : [])].join(' · ') }})</span></span>
    </p>
    <p v-if="canWrite && recall.notice.value !== ''" class="m-quiet shrink-0 px-3 pb-1" role="status" data-recall-notice>{{ recall.notice.value }}</p>
    <UploadProgress v-if="session.uploading.value[chat] !== undefined" class="shrink-0 px-3 py-0.5" :uploading="session.uploading.value[chat]!" @cancel="session.cancelUpload(chat)" />
    <div v-if="canWrite && (files.length > 0 || problem !== '')" class="flex shrink-0 flex-wrap items-center gap-x-3 px-3 py-0.5" data-console-files>
      <span v-for="(f, i) in files" :key="i" class="flex max-w-full items-center gap-1 text-muted">
        <span class="truncate">▤ {{ f.name }}</span>
        <button type="button" class="text-dimmed hover:text-default" :aria-label="fill('removeFile', { name: f.name })" @click="attachments.remove(i)">×</button>
      </span>
      <span v-if="problem !== ''" class="text-error" data-problem>{{ problem }}</span>
    </div>
    <p v-if="talk.problem.value !== ''" class="shrink-0 px-3 text-error" data-conversation-problem>{{ talk.problem.value }}</p>
    <div v-if="canWrite" class="relative flex shrink-0 items-start gap-2 border-y border-accented px-3 py-1.5">
      <ul v-if="suggestions.length > 0" class="absolute bottom-full start-3 end-3 z-20 mb-1 overflow-hidden rounded border border-default bg-default shadow" role="listbox" :aria-label="t('commands')">
        <li v-for="(c, i) in suggestions" :key="c.name" role="option" :aria-selected="i === chosen" class="cursor-pointer px-2 py-0.5" :class="i === chosen ? 'bg-elevated' : ''" @mousedown.prevent="choose(c)">
          {{ c.name }}<span v-if="c.args !== ''" class="text-muted"> {{ c.args }}</span><span v-if="c.about !== ''" class="ms-2 text-xs text-muted">{{ c.about }}</span>
        </li>
      </ul>
      <ConversationBar v-if="talk.phase.value !== 'idle'" :conversation="talk" />
      <template v-else-if="recording">
        <span class="m-status select-none" aria-hidden="true">●</span>
        <span class="flex-1" role="status" data-recording>{{ recordClock }} <span class="m-quiet">{{ t('voice.recording') }}</span></span>
        <button type="button" class="m-system m-press" data-voice-send @click="recorder.stop().then(sendVoice)">[{{ t('send') }}]</button>
        <button type="button" class="m-quiet m-press" data-voice-cancel @click="recorder.cancel()">[{{ t('discard') }}]</button>
      </template>
      <span v-if="talk.phase.value === 'idle' && !recording" class="select-none">›</span>
      <textarea
        v-if="talk.phase.value === 'idle' && !recording"
        ref="input"
        v-model="text"
        rows="1"
        class="m-console-input min-h-[1lh] flex-1 resize-none bg-transparent text-highlighted outline-none"
        :placeholder="next.suggestion.value || t('write')"
        :aria-label="t('write')"
        data-console-input
        @keydown="onKey"
        @paste="onPaste"
      />
      <input ref="picker" type="file" multiple class="hidden" @change="onPick">
      <ActionButton
        v-if="talk.phase.value === 'idle' && !recording && text.trim() === ''" plain :actions="actions" :choice="settings.state.consoleAction"
        :disabled="!online || sending" @choose="settings.set('consoleAction', $event as ConsoleAction)"
      />
      <CameraCapture v-if="shooting" v-model:open="shooting" @taken="(file, extra) => attachments.add(file, extra)" />
    </div>
    <p v-else class="shrink-0 border-y border-accented px-3 py-1 text-muted">{{ t('readOnly') }}</p>
    <div class="m-pane-foot" data-console-status>
      <!-- the mark of the context stands for the project: its name is written only where the server tells no context -->
      <span v-if="project !== null && !(session.has('context') && info?.conversationContext != null)" class="truncate">{{ projectName(agent, project) }}</span>
      <ContextSelect :session="session" :chat="chat" :info="info" :expected="item?.project == null ? 'personal' : 'project:' + item.project" @changed="reloadInfo" />
      <span v-if="info?.model" class="inline-flex min-w-0 truncate" data-console-model>
        <ModelMenu :session="session" :chat="chat" :info="info" @changed="reloadInfo">
          <UIcon v-if="info.choice !== null && info.choice.model === null" name="i-lucide-sparkles" class="shrink-0" :aria-label="t('model.auto')" :title="t('model.auto')" data-auto /><span class="truncate">{{ info.model }}<template v-if="info.effort"> ({{ info.effort }})</template></span>
        </ModelMenu>
      </span>
      <span v-if="fillOf !== null" :class="fillColor" :title="fillHint" :aria-label="fillHint" data-console-context>{{ fillBar }} {{ fillOf }}%<span class="m-foot-wide" data-console-context-numbers> · {{ shortCount(info!.context!.used) }}/{{ shortCount(info!.context!.limit) }}</span></span>
      <span v-if="spend !== null" :title="spend.hint" data-console-usage>{{ spend.text }}</span>
      <span class="ms-auto" :class="status === 'working' ? 'm-status' : ''" data-console-state>● {{ t('status.' + (status === 'working' || status === 'waiting' ? status : 'idle')) }}</span>
    </div>
  </div>
</template>
