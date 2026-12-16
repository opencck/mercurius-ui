<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref } from 'vue';
import { useMenu } from '../app/context-menu.js';
import { ownMessage, useFeed } from '../app/feed.js';
import { isAudio, isImage, type Images } from '../app/images.js';
import VoiceMessage from './VoiceMessage.vue';
import { AGENT_NAME, type Session } from '../app/session.js';
import { factsOf } from '../app/parts.js';
import ImageView from '../components/ImageView.vue';
import MessageText from '../components/MessageText.js';
import { copyText } from '../app/copy.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import type { Step } from '../state/index.js';
import { fill } from './words.js';
import '../console/words.js';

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
  /** buttons of cards work in the member's own chat only */
  buttons: boolean;
  images: Images;
  openLink: (url: string) => void;
  /** null — files are named only (the carrier cannot save one) */
  download: ((chat: string, file: FileRef) => void) | null;
}>();
/** `quote` — the piece of the message the person selected and replies to */
const emit = defineEmits<{ reply: [message: ChatMessage, quote?: string] }>();

/** the height a message is taken to have until it is drawn and measured */
const GUESS = 96;

const feed = useFeed({ session: props.session, chat: () => props.chat, guess: GUESS });
const { agent, conversation, draft, sends, messages, list, loadingOlder, rows, before, after, measure, stepsOf, byId, loadOlder, onScroll } = feed;
const me = computed(() => agent.value.member?.id ?? null);
const online = computed(() => agent.value.connection === 'online');
const resolve = computed(() => props.images.resolver(props.chat));
const copied = ref<string | null>(null);
const viewed = ref<{ url: string; file: FileRef } | null>(null);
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

const showQuoted = (id: string): void => feed.scrollTo(id);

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

const stepIcon = (s: Step): string => (s.state === 'running' ? 'i-lucide-loader-circle' : s.state === 'done' ? 'i-lucide-check' : 'i-lucide-x');
const short = (text: string): string => (text.length > 140 ? text.slice(0, 140) + '…' : text);
</script>

<template>
  <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" data-chat-feed @scroll.passive="onScroll">
    <div class="mx-auto max-w-3xl">
      <div v-if="typeof conversation.older === 'number'" class="mb-3 flex justify-center">
        <UButton size="xs" variant="ghost" icon="i-lucide-chevrons-up" :loading="loadingOlder" data-older @click="loadOlder">{{ t('olderMessages') }}</UButton>
      </div>
      <p v-if="conversation.older !== undefined && conversation.messages.length === 0 && draft === null && sends.length === 0" class="py-8 text-center text-sm text-muted" data-no-messages>{{ t('noMessages') }}</p>
      <p v-else-if="conversation.older === undefined && conversation.messages.length === 0" class="py-8 text-center text-sm text-muted">{{ t('loading') }}</p>

      <div :style="{ height: before + 'px' }" aria-hidden="true" />
      <div
        v-for="row in rows"
        :key="String(row.key)"
        :ref="measure"
        :data-index="row.index"
        class="group flex pb-3"
        :class="mine(messages[row.index]!) ? 'justify-end' : 'justify-start'"
        :data-message-id="messages[row.index]!.id"
        data-message
      >
        <template v-for="m in [messages[row.index]!]" :key="m.id">
          <div class="relative max-w-[85%] min-w-0 rounded-lg px-3 py-2" :class="mine(m) ? 'bg-primary/15' : 'bg-elevated'">
            <p v-if="!mine(m)" class="mb-1 text-xs text-dimmed">
              <span class="font-medium" :class="m.author === 'bot' ? 'text-primary' : ''">{{ nameOf(m) }}</span>
              <span v-if="m.editedAt !== null"> · {{ t('edited') }}</span>
            </p>
            <button v-if="m.replyTo !== null" type="button" class="mb-1 block w-full border-s-2 border-primary/60 ps-2 text-start text-xs text-muted" data-quote @click="showQuoted(m.replyTo!)">
              <template v-if="byId.get(m.replyTo!) !== undefined">
                <span class="font-medium">{{ nameOf(byId.get(m.replyTo!)!) }}</span> <span v-if="m.quote" class="italic" data-quote-piece>«{{ short(m.quote) }}»</span><template v-else>{{ short(byId.get(m.replyTo!)!.text) }}</template>
              </template>
              <span v-else-if="m.quote" class="italic" data-quote-piece>«{{ short(m.quote) }}»</span>
              <template v-else>…</template>
            </button>
            <details v-if="stepsOf.get(m.id) !== undefined" class="mb-2 text-xs text-muted" data-steps>
              <summary class="cursor-pointer select-none">{{ fill('steps', { n: stepsOf.get(m.id)!.length }) }}</summary>
              <ul class="mt-1 space-y-1">
                <li v-for="s in stepsOf.get(m.id)" :key="s.id" class="flex items-center gap-1">
                  <UIcon :name="stepIcon(s)" :class="s.state === 'failed' ? 'text-error' : ''" />
                  <span class="truncate">{{ s.title }}</span>
                </li>
              </ul>
            </details>
            <MessageText v-if="m.author === 'bot'" :text="m.text" :open-link="openLink" :resolve-image="resolve" />
            <p v-else class="whitespace-pre-wrap break-words text-sm">{{ m.text }}</p>
            <div v-for="(f, i) in m.files" :key="i" class="mt-2 text-sm">
              <VoiceMessage v-if="isAudio(f)" :chat="chat" :file="f" :images="images" />
              <div v-else-if="imageOf(f) !== null">
                <img
                  :src="imageOf(f)!" :alt="f.name" class="max-h-80 max-w-full cursor-zoom-in rounded" role="button" tabindex="0" :title="t('console.openImage')" data-chat-image
                  @click="viewed = { url: imageOf(f)!, file: f }" @keydown.enter="viewed = { url: imageOf(f)!, file: f }"
                >
                <p class="flex min-w-0 items-center gap-2 text-xs text-dimmed">
                  <span class="truncate">{{ f.name }}</span>
                  <UButton v-if="download !== null" size="xs" variant="link" icon="i-lucide-download" data-chat-download @click="download(chat, f)">{{ t('download') }}</UButton>
                </p>
              </div>
              <span v-else class="inline-flex max-w-full items-center gap-1 text-muted">
                <UIcon name="i-lucide-paperclip" class="shrink-0" />
                <span class="truncate">{{ f.name }}</span>
                <span v-if="f.size > 0" class="shrink-0 text-xs text-dimmed">{{ factsOf(f, t('console.units')).join(' · ') }}</span>
                <UButton v-if="download !== null && f.file !== null" size="xs" variant="link" icon="i-lucide-download" data-chat-download @click="download(chat, f)">{{ t('download') }}</UButton>
              </span>
            </div>
            <template v-if="buttons">
              <div v-for="(line, r) in m.buttons" :key="r" class="mt-2 flex flex-wrap gap-2">
                <UButton v-for="(b, j) in line" :key="j" size="xs" color="secondary" variant="outline" :disabled="!online" @click="session.press(m.id, b.data)">{{ b.text }}</UButton>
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

      <div v-if="draft !== null" class="mb-3 flex justify-start" data-draft>
        <div class="max-w-[85%] min-w-0 rounded-lg bg-elevated px-3 py-2">
          <p class="mb-1 text-xs font-medium text-primary">{{ AGENT_NAME }}</p>
          <details v-if="draft.steps.length > 0" class="mb-2 text-xs text-muted" data-steps>
            <summary class="flex cursor-pointer select-none items-center gap-1">
              <UIcon :name="stepIcon(draft.steps.at(-1)!)" :class="draft.steps.at(-1)!.state === 'running' ? 'animate-spin' : ''" />
              <span class="truncate">{{ draft.steps.at(-1)!.title }}</span>
              <span class="shrink-0">· {{ fill('steps', { n: draft.steps.length }) }}</span>
            </summary>
            <ul class="mt-1 space-y-1">
              <li v-for="s in draft.steps" :key="s.id" class="flex items-center gap-1">
                <UIcon :name="stepIcon(s)" :class="s.state === 'running' ? 'animate-spin' : s.state === 'failed' ? 'text-error' : ''" />
                <span class="truncate">{{ s.title }}</span>
              </li>
            </ul>
          </details>
          <MessageText v-if="draft.text !== ''" :text="draft.text" streaming :open-link="openLink" :resolve-image="resolve" />
          <p v-else class="text-sm text-muted">{{ t('working') }}</p>
        </div>
      </div>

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
    </div>
    <ImageView :url="viewed?.url ?? null" :name="viewed?.file.name ?? ''" :can-save="download !== null" @save="viewed !== null && download?.(chat, viewed.file)" @close="viewed = null" />
  </div>
</template>

