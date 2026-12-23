<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UTextarea from '@nuxt/ui/components/Textarea.vue';
import UploadProgress from './UploadProgress.vue';
import CameraCapture from './CameraCapture.vue';
import ConversationBar from './ConversationBar.vue';
import ActionButton, { type InputAction } from '../components/ActionButton.vue';
import { conversationOptions, useSettings, type ChatAction } from '../settings/index.js';
import { useConversation } from '../app/conversation.js';
import { canCapture } from '../app/camera.js';
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { insertText } from '../app/text-drop.js';
import type { Drafts } from '../app/drafts.js';
import { useAttachments } from '../app/attachments.js';
import { activateInput, liveText } from '../app/type-focus.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatItem, ChatMessage } from '../protocol/index.js';
import { useCommands } from '../app/feed.js';
import { useRecall } from '../app/recall.js';
import { useNextMessage } from '../app/next-message.js';
import { useUnsaved } from '../app/guards.js';
import { canRecord, createRecorder, type Recording } from '../app/recorder.js';
import { mayCarrySecret } from '../protocol/manage.js';
import { emptyConversation, liveStream, own } from '../state/index.js';
import { fill } from './words.js';

// The input of a chat: several lines (Enter sends, Shift+Enter breaks the line), the commands of the member after
// "/", files chosen, dropped or pasted, a reply to a message, the stop of a running turn, a draft kept per chat. In a
// place of a messenger it says where the message goes.
// spec: brief/client-app.md#вид-чат (main repository) — ввод
const props = defineProps<{
  session: Session;
  chat: string;
  item: ChatItem | null;
  replyTo: ChatMessage | null;
  /** the piece of the replied message the person selected; null — the reply is to the whole message */
  quote?: string | null;
  drafts: Drafts;
}>();
const emit = defineEmits<{ clearReply: [] }>();

const agent = computed(() => props.session.agent.value);
const online = computed(() => agent.value.connection === 'online');
const conversation = computed(() => own(agent.value.conversations, props.chat) ?? emptyConversation(props.chat));
const working = computed(() => liveStream(conversation.value) !== null || conversation.value.status === 'working');
const maxFiles = computed(() => agent.value.limits?.files ?? 10);

const text = ref(props.drafts.get(props.chat));
const attachments = useAttachments({ canAttach: () => props.session.canAttach, max: () => maxFiles.value, maxSize: () => props.session.maxUpload.value });
const { files, problem } = attachments;
const take = (list: FileList | File[] | null | undefined): void => attachments.take(list);
// spec: brief/client-app.md#фото-и-видео-с-камеры (main repository) — the button only where the carrier has a camera API
const canCamera = canCapture();
const shooting = ref(false);
const settings = useSettings();
// spec: brief/client-app.md#живой-разговор (main repository) — the conversation in place of the input while it lasts
const talk = useConversation(props.session, () => props.chat, { options: () => conversationOptions(settings) });
const talking = computed(() => talk.phase.value !== 'idle');
const sending = ref(false);
// spec: brief/client-app.md#отзыв-сообщения (main repository)
const recall = useRecall({ session: props.session, chat: () => props.chat, text, attachments, drafts: props.drafts, group: () => props.item !== null && props.item.kind !== 'private', enabled: () => true, working: () => working.value });
const picker = ref<HTMLInputElement | null>(null);

watch(() => props.chat, (chat, before) => {
  props.drafts.set(before, text.value);
  text.value = props.drafts.get(chat);
  attachments.clear();
  sending.value = false;
});
watch(text, (v) => props.drafts.set(props.chat, v));
// a text with a secret is not kept as a draft, files are uploading, a voice is being recorded: closing now loses them
useUnsaved(() => sending.value || files.value.length > 0 || recorder.state.value === 'recording' || (text.value.trim() !== '' && mayCarrySecret(text.value)));

// spec: brief/client-app.md#голос-в-клиентском-приложении — the button only where the agent recognizes speech
const recorder = createRecorder((r) => void sendVoice(r));
const canVoice = computed(() => props.session.canAttach && props.session.has('voice') && canRecord());
const recording = computed(() => recorder.state.value === 'recording' || recorder.state.value === 'asking');
const clock = computed(() => `${Math.floor(recorder.seconds.value / 60)}:${String(recorder.seconds.value % 60).padStart(2, '0')}`);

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
  const sent = await props.session.send(props.chat, '', {
    files: [{ name: r.name, size: r.blob.size, type: r.type, blob: r.blob, voice: { duration: r.duration } }],
    ...(props.replyTo === null ? {} : { replyTo: props.replyTo.id, ...(props.quote ? { quote: props.quote } : {}) }),
  });
  sending.value = false;
  if (sent) {
    emit('clearReply');
  }
}

watch(() => props.chat, () => recorder.cancel());
onUnmounted(() => recorder.cancel());

const { suggestions, chosen, choose, key: suggestKey, enter: suggestEnter } = useCommands(props.session, text);
// spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
const next = useNextMessage({ session: props.session, chat: () => props.chat, text, status: () => (liveStream(conversation.value) !== null ? 'working' : conversation.value.status), enabled: () => settings.state.nextMessage !== 'off', model: () => (settings.state.nextMessage === 'on' ? null : settings.state.nextMessage) });

// one button for the voice: a live conversation or a voice message, whichever the person chose for it
// spec: brief/client-app.md#кнопка-действия-у-поля-ввода (main repository)
const actions = computed<InputAction[]>(() => [
  ...(canVoice.value ? [{ id: 'voice', icon: 'i-lucide-mic', label: t('voice.record'), mark: 'data-voice-record', run: () => void record() }] : []),
  ...(talk.available.value ? [{ id: 'talk', icon: 'i-lucide-audio-waveform', label: t('conversation.start'), mark: 'data-conversation-start', run: () => void talk.start() }] : []),
]);

const place = computed(() => (props.item?.kind === 'place' ? props.item.messenger ?? '' : null));
const canSend = computed(() => (text.value.trim() !== '' || files.value.length > 0) && !sending.value && (files.value.length === 0 || online.value));

// the open chat takes what is typed or pasted while the focus is on no field
// spec: brief/client-app.md#вид-консоль (main repository) — ввод без щелчка по полю
const release = activateInput({
  insert: (s) => {
    text.value += s;
  },
  // a dictation started here goes to this chat's draft, whatever chat is on screen when its text comes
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
    const el = document.querySelector<HTMLTextAreaElement>('[data-composer] textarea[data-input]');
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  },
});
onUnmounted(() => release());

/** the longest message, when the server has not told its own */
const MAX_TEXT = 65_536;
/** Puts text into the input where its caret is: what was dragged onto the chat; nothing is sent. */
function put(dropped: string): void {
  const el = document.querySelector<HTMLTextAreaElement>('[data-composer] textarea[data-input]');
  const at = el === null ? null : { start: el.selectionStart, end: el.selectionEnd };
  const next = insertText(text.value, dropped, at, props.session.agent.value.limits?.text ?? MAX_TEXT);
  text.value = next.value;
  void nextTick(() => {
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(next.caret, next.caret);
  });
}

/** Files and text dropped on the chat (the feed or the input) come here: files as chosen ones do, text into the input. */
defineExpose({ take, put });

async function submit(): Promise<void> {
  if (!canSend.value) {
    return;
  }
  const chat = props.chat;
  sending.value = true;
  const sent = await props.session.send(chat, text.value, {
    ...(files.value.length > 0 ? { files: files.value } : {}),
    ...(props.replyTo === null ? recall.reply() : { replyTo: props.replyTo.id, ...(props.quote ? { quote: props.quote } : {}) }),
  });
  if (props.chat !== chat) {
    // the person moved to another chat while the files went: its draft stays, the sent chat's draft goes
    if (sent) {
      props.drafts.set(chat, '');
    }
    return;
  }
  sending.value = false;
  if (sent) {
    next.drop();
    recall.done();
    text.value = '';
    attachments.clear();
    emit('clearReply');
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.isComposing) {
    return;
  }
  if (suggestKey(e) || next.key(e) || recall.key(e)) {
    e.preventDefault();
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!suggestEnter()) {
      void submit();
    }
  } else if (e.key === 'Escape') {
    if (props.replyTo !== null) {
      emit('clearReply');
    } else if (working.value && place.value === null) {
      void props.session.stopRun(props.chat);
    }
  }
}

function onPaste(e: ClipboardEvent): void {
  const pasted = e.clipboardData?.files;
  if (pasted !== undefined && pasted.length > 0) {
    e.preventDefault();
    take(pasted);
  }
}

function onPick(e: Event): void {
  take((e.target as HTMLInputElement).files);
  (e.target as HTMLInputElement).value = '';
}
</script>

<template>
  <div class="relative shrink-0 border-t border-default p-3" data-composer>
    <div class="mx-auto max-w-3xl">
      <ul v-if="suggestions.length > 0" class="absolute bottom-full start-3 end-3 z-20 mx-auto mb-1 max-w-3xl overflow-hidden rounded border border-default bg-default shadow" role="listbox" :aria-label="t('commands')" data-suggestions>
        <li
          v-for="(c, i) in suggestions"
          :key="c.name"
          role="option"
          :aria-selected="i === chosen"
          class="cursor-pointer px-3 py-1.5 text-sm"
          :class="i === chosen ? 'bg-elevated' : ''"
          @mousedown.prevent="choose(c)"
        >
          <span class="font-mono">{{ c.name }}</span><span v-if="c.args !== ''" class="font-mono text-muted"> {{ c.args }}</span>
          <span v-if="c.about !== ''" class="ms-2 text-xs text-muted">{{ c.about }}</span>
        </li>
      </ul>
      <div v-if="replyTo !== null" class="mb-2 flex items-center gap-2 border-s-2 border-primary/60 ps-2 text-xs text-muted" data-replying>
        <UIcon name="i-lucide-reply" class="shrink-0" />
        <span class="min-w-0 flex-1 truncate">{{ fill('replyTo', { name: replyTo.name || 'Mercurius' }) }}: <span v-if="quote" class="italic" data-replying-quote>«{{ quote }}»</span><template v-else>{{ replyTo.text }}</template></span>
        <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('cancel')" @click="emit('clearReply')" />
      </div>
      <ul v-if="files.length > 0" class="mb-2 flex flex-wrap gap-2" data-attachments>
        <li v-for="(f, i) in files" :key="i" class="flex max-w-full items-center gap-1 rounded bg-elevated px-2 py-1 text-xs">
          <UIcon name="i-lucide-paperclip" class="shrink-0" />
          <span class="truncate">{{ f.name }}</span>
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="fill('removeFile', { name: f.name })" @click="attachments.remove(i)" />
        </li>
      </ul>
      <UploadProgress v-if="session.uploading.value[chat] !== undefined" class="mb-2" :uploading="session.uploading.value[chat]!" @cancel="session.cancelUpload(chat)" />
      <p v-if="problem !== ''" class="mb-2 text-xs text-error" data-problem>{{ problem }}</p>
      <p v-if="talk.problem.value !== ''" class="mb-2 text-xs text-error" data-conversation-problem>{{ talk.problem.value }}</p>
      <p v-if="recall.count.value > 0 || recall.editing.value || recall.notice.value !== ''" class="mb-2 flex flex-wrap items-center gap-x-3 text-xs text-muted" data-recall>
        <template v-if="recall.count.value > 0">
          <span class="inline-flex items-center gap-1"><UIcon name="i-lucide-clock" />{{ fill('waiting.line', { n: recall.count.value }) }}</span>
          <UButton size="xs" variant="link" icon="i-lucide-pencil" title="↑" data-recall-edit @click="recall.edit()">{{ t('waiting.edit') }}</UButton>
          <UButton size="xs" variant="link" color="neutral" icon="i-lucide-undo-2" title="Ctrl+X" data-recall-discard @click="recall.discard()">{{ t('waiting.discard') }}</UButton>
        </template>
        <span v-if="recall.notice.value !== ''" role="status" data-recall-notice>{{ recall.notice.value }}</span>
        <span v-if="recall.editing.value && working" data-recall-editing>{{ t('waiting.editing') }}</span>
      </p>
      <p v-if="place !== null" class="mb-2 text-xs text-muted" data-to-messenger>{{ fill('toMessenger', { messenger: t('kind.' + (place === 'telegram' || place === 'slack' ? place : 'place')) }) }}</p>
      <form class="flex items-end gap-2" @submit.prevent="submit">
        <input ref="picker" type="file" multiple class="hidden" @change="onPick" />
        <UButton v-if="session.canAttach" color="neutral" variant="ghost" icon="i-lucide-paperclip" :aria-label="t('attach')" :disabled="!online" data-attach @click="picker?.click()" />
        <UButton v-if="session.canAttach && canCamera && !recording && !talking" color="neutral" variant="ghost" icon="i-lucide-camera" :aria-label="t('camera')" :title="t('camera')" :disabled="!online" data-camera-open @click="shooting = true" />
        <ConversationBar v-if="talking" :conversation="talk" />
        <div v-else-if="recording" class="flex flex-1 items-center gap-2 rounded-md border border-error/40 px-3 py-1.5 text-sm" role="status" data-recording>
          <span class="size-2 animate-pulse rounded-full bg-error" aria-hidden="true" />
          <span class="font-mono">{{ clock }}</span>
          <span class="text-xs text-muted">{{ t('voice.recording') }}</span>
        </div>
        <UTextarea v-else v-model="text" :rows="1" autoresize :maxrows="10" :placeholder="next.suggestion.value || t('write')" class="flex-1" data-input @keydown="onKey" @paste="onPaste" />
        <UButton v-if="working && place === null" color="error" variant="soft" icon="i-lucide-square" :disabled="!online" :aria-label="t('stop')" data-stop @click="session.stopRun(chat)" />
        <template v-if="talking" />
        <template v-else-if="recording">
          <UButton color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="t('voice.cancel')" data-voice-cancel @click="recorder.cancel()" />
          <UButton icon="i-lucide-send" :aria-label="t('voice.send')" data-voice-send @click="recorder.stop().then(sendVoice)" />
        </template>
        <template v-else>
          <ActionButton v-if="actions.length > 0 && text.trim() === '' && files.length === 0" :actions="actions" :choice="settings.state.chatAction" :disabled="!online || sending" @choose="settings.set('chatAction', $event as ChatAction)" />
          <UButton v-else type="submit" icon="i-lucide-send" :disabled="!canSend" :loading="sending" :aria-label="t('send')" data-send />
        </template>
      </form>
      <CameraCapture v-if="shooting" v-model:open="shooting" @taken="(file, extra) => attachments.add(file, extra)" />
    </div>
  </div>
</template>
