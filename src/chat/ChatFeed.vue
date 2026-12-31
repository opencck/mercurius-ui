<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, provide, ref } from 'vue';
import { useMenu } from '../app/context-menu.js';
import { ownMessage, useFeed } from '../app/feed.js';
import { isAudio, isImage, isTextFile, type Images } from '../app/images.js';
import { partTarget, stepsTarget, type Viewer } from '../app/viewer.js';
import { OPEN_WHOLE } from '../render/whole.js';
import ChatSteps from './ChatSteps.vue';
import type { OpenPart } from '../console/steps.js';
import TurnWord from '../components/TurnWord.vue';
import { useChatSettings } from '../app/chat-settings.js';
import VideoMessage from './VideoMessage.vue';
import VoiceMessage from './VoiceMessage.vue';
import { AGENT_NAME, type Session } from '../app/session.js';
import { factsOf, mediaOf } from '../app/parts.js';
import MessageText from '../components/MessageText.js';
import PersonText from '../components/PersonText.js';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import { turnGoing, type Step } from '../state/index.js';
import '../console/words.js';
import '../viewer/words.js';

// The messages of one chat: the loaded history with the older pages coming as the person scrolls up (the place on
// screen stays), the answer being written, the steps of a turn folded into one line, files and pictures, buttons of
// cards, the sends waiting for a receipt. The list is virtual: only the messages near the view are in the page, each
// measured as it draws, so a chat of thousands of messages stays light. Text of the agent and of people is never
// markup.
// spec: brief/client-app.md#вид-чат (main repository) — лента
const props = defineProps<{
  session: Session;
  chat: string;
  /** a group chat or a place: names of people are shown */
  group: boolean;
  canWrite: boolean;
  /** buttons of cards work in a chat the member reads alone */
  buttons: boolean;
  images: Images;
  /** where the steps of a turn, long code and files open */
  viewer: Viewer;
  openLink: (url: string) => void;
  /** null — files are named only (the carrier cannot save one) */
  download: ((chat: string, file: FileRef) => void) | null;
}>();
/** `quote` — the piece of the message the person selected and replies to */
const emit = defineEmits<{ reply: [message: ChatMessage, quote?: string]; recall: [what: 'edit' | 'discard'] }>();

/** the height a message is taken to have until it is drawn and measured */
const GUESS = 96;

const feed = useFeed({ session: props.session, chat: () => props.chat, guess: GUESS });
const { agent, conversation, draft, tail, under, sends, messages, list, loadingOlder, loadingNewer, away, missed, rows, before, after, measure, stepsOf, byId, loadOlder, toLatest, onScroll } = feed;
const chatSettings = useChatSettings(props.session, () => props.chat, () => turnGoing(conversation.value));
const me = computed(() => agent.value.member?.id ?? null);
const online = computed(() => agent.value.connection === 'online');
const resolve = computed(() => props.images.resolver(props.chat));
const copied = ref<string | null>(null);
const view = (file: FileRef): void => props.viewer.open({ kind: 'file', chat: props.chat, file });
/** a file of the plain line the panel shows: a text */
const opens = (f: FileRef): boolean => f.file !== null && isTextFile(f.name, f.mime);
const openPart = (part: OpenPart): void => props.viewer.open(partTarget(props.chat, part));
const openSteps = (message: string | null, steps: Step[], focus: string | null): void => props.viewer.open(stepsTarget(props.session, props.chat, message, steps, focus));
/** what is opened of the thoughts, kept here: a message scrolled away comes back as it was */
const opened = ref<ReadonlySet<string>>(new Set());
function toggle(key: string): void {
  const next = new Set(opened.value);
  if (!next.delete(key)) {
    next.add(key);
  }
  opened.value = next;
}
const working = computed(() => turnGoing(conversation.value) === 'working');
// a long block shows its beginning here and opens whole in the panel: the feed keeps its height
provide(OPEN_WHOLE, { open: whole => props.viewer.open({ ...whole, chat: props.chat }), word: 'code.whole', all: true });
const mine = (m: ChatMessage): boolean => ownMessage(m, me.value, props.group);
const nameOf = (m: ChatMessage): string => (m.author === 'bot' ? m.name || AGENT_NAME : m.name);

function imageOf(f: FileRef): string | null {
  // read the version so a picture that finished loading draws
  void props.images.version.value;
  return f.file !== null && isImage(f.name, f.mime) ? props.images.url(props.chat, f.file) : null;
}

async function copy(m: ChatMessage): Promise<void> {
  if (await copyText(m.text)) {
    copied.value = m.id;
    setTimeout(() => { if (copied.value === m.id) copied.value = null; }, 1500);
  }
}

const showQuoted = (id: string): void => void feed.scrollTo(id);

// the right button on a message: reply, copy it; the menu adds copying a selection and links by itself
useMenu(list, (target) => {
  const m = target.message === null ? undefined : byId.value.get(target.message.id);
  if (m === undefined) {
    return [];
  }
  return [[
    ...(props.canWrite && target.message!.selected ? [{ label: t('menu.quote'), icon: 'i-lucide-quote', run: () => emit('reply', m, target.message!.text) }] : []),
    ...(props.canWrite ? [{ label: t('reply'), icon: 'i-lucide-reply', run: () => emit('reply', m) }] : []),
    ...(m.text !== '' ? [{ label: t('menu.copyMessage'), icon: 'i-lucide-copy', run: () => void copy(m) }] : []),
  ]];
});

const short = (text: string): string => (text.length > 140 ? text.slice(0, 140) + '…' : text);
</script>

<template>
  <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" data-chat-feed @scroll.passive="onScroll">
    <div class="mx-auto max-w-3xl">
      <div v-if="typeof conversation.older === 'number'" class="mb-3 flex justify-center">
        <UButton size="xs" variant="ghost" icon="i-lucide-chevrons-up" :loading="loadingOlder" data-older @click="loadOlder">{{ t('olderMessages') }}</UButton>
      </div>
      <p v-if="conversation.older !== undefined && conversation.messages.length === 0 && draft === null && tail.length === 0 && sends.length === 0" class="py-8 text-center text-sm text-muted" data-no-messages>{{ t('noMessages') }}</p>
      <p v-else-if="conversation.older === undefined && conversation.messages.length === 0" class="py-8 text-center text-sm text-muted">{{ t('loading') }}</p>

      <div :style="{ height: before + 'px' }" aria-hidden="true" />
      <div
        v-for="row in rows"
        :key="String(row.key)"
        :ref="measure"
        :data-index="row.index"
        class="group flex flex-col pb-3"
        :class="mine(messages[row.index]!) ? 'items-end' : 'items-start'"
        :data-message-id="messages[row.index]!.id"
        data-message
      >
        <template v-for="m in [messages[row.index]!]" :key="m.id">
          <!-- what was done before a message of a person is the agent's: at its side, over the message -->
          <div v-if="m.author === 'person' && stepsOf.get(m.id) !== undefined" class="mb-3 max-w-[85%] min-w-0 self-start rounded-lg bg-elevated px-3 pt-2" data-chat-before>
            <ChatSteps :steps="stepsOf.get(m.id)!" :opened="opened" :open-link="openLink" :resolve-image="resolve" @toggle="toggle" @open="openSteps(m.id, stepsOf.get(m.id)!, $event)" @part="openPart" />
          </div>
          <div class="relative max-w-[85%] min-w-0 rounded-lg px-3 py-2" :class="mine(m) ? 'bg-primary/15' : 'bg-elevated'">
            <p v-if="!mine(m)" class="mb-1 text-xs text-dimmed">
              <span class="font-medium" :class="m.author === 'bot' ? 'text-primary' : ''">{{ nameOf(m) }}</span>
            </p>
            <button v-if="m.replyTo !== null" type="button" class="mb-1 block w-full border-s-2 border-primary/60 ps-2 text-start text-xs text-muted" data-quote @click="showQuoted(m.replyTo!)">
              <template v-if="byId.get(m.replyTo!) !== undefined">
                <span class="font-medium">{{ nameOf(byId.get(m.replyTo!)!) }}</span> <span v-if="m.quote" class="italic" data-quote-piece>«{{ short(m.quote) }}»</span><template v-else>{{ short(byId.get(m.replyTo!)!.text) }}</template>
              </template>
              <span v-else-if="m.quote" class="italic" data-quote-piece>«{{ short(m.quote) }}»</span>
              <template v-else>…</template>
            </button>
            <ChatSteps v-if="m.author === 'bot' && stepsOf.get(m.id) !== undefined" :steps="stepsOf.get(m.id)!" :opened="opened" :open-link="openLink" :resolve-image="resolve" @toggle="toggle" @open="openSteps(m.id, stepsOf.get(m.id)!, $event)" @part="openPart" />
            <MessageText v-if="m.author === 'bot'" :text="m.text" :open-link="openLink" :resolve-image="resolve" />
            <PersonText v-else :text="m.text" />
            <div v-for="(f, i) in m.files" :key="i" class="mt-2 text-sm">
              <VoiceMessage v-if="isAudio(f)" :chat="chat" :file="f" :images="images" />
              <VideoMessage v-else-if="mediaOf(f) === 'video'" :chat="chat" :file="f" :images="images" :download="download" @view="view" />
              <div v-else-if="imageOf(f) !== null">
                <img
                  :src="imageOf(f)!" :alt="f.name" class="max-h-80 max-w-full cursor-zoom-in rounded" role="button" tabindex="0" :title="t('console.openImage')" data-chat-image
                  @click="view(f)" @keydown.enter="view(f)"
                >
                <p class="flex min-w-0 items-center gap-2 text-xs text-dimmed">
                  <span class="truncate">{{ f.name }}</span>
                  <UButton v-if="download !== null" size="xs" variant="link" icon="i-lucide-download" data-chat-download @click="download(chat, f)">{{ t('download') }}</UButton>
                </p>
              </div>
              <span v-else class="inline-flex max-w-full items-center gap-1 text-muted">
                <UIcon name="i-lucide-paperclip" class="shrink-0" />
                <button v-if="opens(f)" type="button" class="truncate underline underline-offset-2 hover:text-highlighted" :title="t('viewer.open')" data-chat-file @click="view(f)">{{ f.name }}</button>
                <span v-else class="truncate">{{ f.name }}</span>
                <span v-if="mediaOf(f) === 'unknown'" class="shrink-0 text-xs text-dimmed">{{ t('chat.attachment') }}: {{ f.kind }}</span>
                <span v-if="f.size > 0" class="shrink-0 text-xs text-dimmed">{{ factsOf(f, t('console.units')).join(' · ') }}</span>
                <UButton v-if="download !== null && f.file !== null" size="xs" variant="link" icon="i-lucide-download" data-chat-download @click="download(chat, f)">{{ t('download') }}</UButton>
              </span>
            </div>
            <template v-if="buttons">
              <div v-for="(line, r) in m.buttons" :key="r" class="mt-2 flex flex-wrap gap-2">
                <UButton v-for="(b, j) in line" :key="j" size="xs" color="secondary" variant="outline" :disabled="!online" @click="session.press(chat, m.id, b.data)">{{ b.text }}</UButton>
              </div>
            </template>
            <div class="absolute -top-3 end-2 flex gap-0.5 rounded border border-default bg-default opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-within:opacity-100" data-message-actions>
              <UButton v-if="canWrite" size="xs" color="neutral" variant="ghost" icon="i-lucide-reply" :aria-label="t('reply')" data-reply @click="emit('reply', m)" />
              <UButton v-if="m.text !== ''" size="xs" color="neutral" variant="ghost" :icon="copied === m.id ? 'i-lucide-check' : 'i-lucide-copy'" :aria-label="t(copied === m.id ? 'copied' : 'copy')" data-copy @click="copy(m)" />
            </div>
          </div>
        </template>
      </div>
      <div :style="{ height: after + 'px' }" aria-hidden="true" />

      <!-- spec: brief/client-app.md#окно-ленты (main repository) — the answer being written is at the end of the chat, which is pages away -->
      <div v-if="(draft !== null || tail.length > 0) && !away" class="mb-3 flex justify-start" data-draft>
        <div class="max-w-[85%] min-w-0 rounded-lg bg-elevated px-3 py-2">
          <p class="mb-1 text-xs font-medium text-primary">{{ AGENT_NAME }}</p>
          <ChatSteps v-if="tail.length > 0" :steps="tail" :live="working" :opened="opened" :open-link="openLink" :resolve-image="resolve" @toggle="toggle" @open="openSteps(null, tail, $event)" @part="openPart" />
          <MessageText v-if="draft !== null && draft.text !== ''" :text="draft.text" streaming :open-link="openLink" :resolve-image="resolve" />
          <p v-else-if="working || draft !== null" class="text-sm"><TurnWord :settings="chatSettings" /></p>
        </div>
      </div>

      <!-- spec: brief/client-app.md#порядок-ленты (main repository) — sent during the turn: under the work until the agent reads it; no word says that it waits, the clock does -->
      <template v-if="!away">
        <div v-for="u in under" :key="u.message.id" class="mb-3 flex" :class="mine(u.message) ? 'justify-end' : 'justify-start'" :data-message-id="u.message.id" :data-waiting="u.waiting || undefined" data-held>
          <div class="flex max-w-[85%] min-w-0 items-end gap-1">
            <template v-if="u.waiting && canWrite && mine(u.message)">
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" :aria-label="t('waiting.edit')" :title="t('waiting.edit') + ' (↑)'" data-recall-edit @click="emit('recall', 'edit')" />
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-undo-2" :aria-label="t('waiting.discard')" :title="t('waiting.discard') + ' (Ctrl+X)'" data-recall-discard @click="emit('recall', 'discard')" />
            </template>
            <div class="min-w-0 rounded-lg px-3 py-2 opacity-60" :class="mine(u.message) ? 'bg-primary/15' : 'bg-elevated'">
              <p v-if="!mine(u.message)" class="mb-1 text-xs font-medium text-dimmed">{{ nameOf(u.message) }}</p>
              <PersonText :text="u.message.text" />
              <p v-if="u.message.files.length > 0 || u.waiting" class="mt-1 flex items-center gap-1 text-xs text-muted">
                <template v-if="u.message.files.length > 0"><UIcon name="i-lucide-paperclip" />{{ u.message.files.length }}</template>
                <UIcon v-if="u.waiting" name="i-lucide-clock" class="ms-auto" role="img" :title="t('waiting.hint')" :aria-label="t('waiting.hint')" data-waiting-mark />
              </p>
            </div>
          </div>
        </div>
      </template>

      <div v-for="p in sends" :key="p.clientId" class="mb-3 flex justify-end" data-pending>
        <div class="max-w-[85%] rounded-lg bg-primary/15 px-3 py-2" :class="p.status === 'sending' ? 'opacity-60' : ''">
          <p class="whitespace-pre-wrap break-words text-sm">{{ p.text }}</p>
          <p v-if="(p.files?.length ?? 0) > 0" class="mt-1 flex items-center gap-1 text-xs text-muted"><UIcon name="i-lucide-paperclip" />{{ p.files!.length }}</p>
          <p v-if="p.status === 'sending' && !online" class="mt-1 flex items-center gap-1 text-xs text-muted" data-queued><UIcon name="i-lucide-clock" />{{ t('queued') }}</p>
          <p v-if="p.status === 'failed'" class="mt-1 flex flex-wrap items-center gap-2 text-xs text-error">
            <span>{{ p.error }}</span>
            <UButton size="xs" variant="link" data-retry @click="session.retry(p.clientId)">{{ t('retry') }}</UButton>
            <UButton size="xs" variant="link" color="neutral" @click="session.drop(p.clientId)">{{ t('discard') }}</UButton>
          </p>
        </div>
      </div>
      <p v-if="conversation.answer !== null" class="text-center text-sm" :class="conversation.answer.alert ? 'text-warning' : 'text-muted'">{{ conversation.answer.text }}</p>
      <div v-if="away" class="sticky bottom-0 flex justify-center pb-1">
        <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-chevrons-down" :loading="loadingNewer" data-latest @click="toLatest">{{ t('toLatest') }}<template v-if="missed > 0"> · {{ missed }}</template></UButton>
      </div>
    </div>
  </div>
</template>

