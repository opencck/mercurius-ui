<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { useVirtualizer } from '@tanstack/vue-virtual';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { isImage, type Images } from '../app/images.js';
import { AGENT_NAME, type Session } from '../app/session.js';
import MessageText from '../components/MessageText.js';
import { t } from '../i18n.js';
import type { ChatMessage, FileRef } from '../protocol/index.js';
import { emptyConversation, liveStream, own, pendingOf, type Step } from '../state/index.js';
import { fill } from './words.js';

// The messages of one chat: the loaded history with the older pages coming as the person scrolls up (the place on
// screen stays), the answer being written, the steps of a turn folded into one line, files and pictures, buttons of
// cards, the sends waiting for a receipt. The list is virtual: only the messages near the view are in the page, each
// measured as it draws, so a chat of thousands of messages stays light. Text of the agent and of people is never
// markup.
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — лента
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
const emit = defineEmits<{ reply: [message: ChatMessage] }>();

/** closer than this to the bottom, new messages keep the view at the bottom; closer to the top, older ones load */
const STICK = 80;
/** the height a message is taken to have until it is drawn and measured */
const GUESS = 96;

const agent = computed(() => props.session.agent.value);
const me = computed(() => agent.value.member?.id ?? null);
const conversation = computed(() => own(agent.value.conversations, props.chat) ?? emptyConversation(props.chat));
const draft = computed(() => liveStream(conversation.value));
const sends = computed(() => pendingOf(agent.value, props.chat).filter(p => p.status !== 'sent'));
const online = computed(() => agent.value.connection === 'online');
const resolve = computed(() => props.images.resolver(props.chat));

const list = ref<HTMLElement | null>(null);
const atBottom = ref(true);
const loadingOlder = ref(false);
const copied = ref<string | null>(null);

const messages = computed(() => conversation.value.messages);
const virtualizer = useVirtualizer(computed(() => ({
  count: messages.value.length,
  getScrollElement: () => list.value,
  estimateSize: () => GUESS,
  overscan: 6,
  getItemKey: (i: number) => messages.value[i]?.id ?? i,
  // a page before the first layout (and a test without layout) draws a screenful
  initialRect: { width: 800, height: 800 },
})));
const rows = computed(() => virtualizer.value.getVirtualItems());
/** the space of the messages above and below the drawn ones, so the scroll bar is the whole chat */
const before = computed(() => rows.value[0]?.start ?? 0);
const after = computed(() => Math.max(0, virtualizer.value.getTotalSize() - (rows.value.at(-1)?.end ?? 0)));
const measure = (el: unknown): void => {
  if (el instanceof Element) {
    virtualizer.value.measureElement(el);
  }
};
/** the steps of each finished turn, by the message its answer became */
const stepsOf = computed(() => {
  const out = new Map<string, Step[]>();
  for (const s of conversation.value.streams) {
    if (s.done && s.message !== null && s.steps.length > 0) {
      out.set(s.message, s.steps);
    }
  }
  return out;
});
const byId = computed(() => new Map(conversation.value.messages.map(m => [m.id, m] as const)));
const mine = (m: ChatMessage): boolean => m.author === 'person' && (m.member === null ? !props.group : m.member === me.value);
const nameOf = (m: ChatMessage): string => (m.author === 'bot' ? m.name || AGENT_NAME : m.name);

/** To the end of the chat; again on the next frame, when the messages just drawn are measured. */
function toBottom(): void {
  const go = (): void => {
    const el = list.value;
    if (el !== null) {
      el.scrollTop = el.scrollHeight;
    }
  };
  go();
  requestAnimationFrame(go);
}

/** Loads the older page and keeps what the person looks at where it was. */
async function loadOlder(): Promise<void> {
  const el = list.value;
  if (loadingOlder.value || typeof conversation.value.older !== 'number') {
    return;
  }
  loadingOlder.value = true;
  const fromBottom = el === null ? 0 : el.scrollHeight - el.scrollTop;
  await props.session.older(props.chat);
  await nextTick();
  if (el !== null) {
    el.scrollTop = el.scrollHeight - fromBottom;
  }
  loadingOlder.value = false;
}

async function onScroll(): Promise<void> {
  const el = list.value;
  if (el === null) {
    return;
  }
  atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < STICK;
  if (el.scrollTop <= STICK) {
    await loadOlder();
  }
}

watch(() => props.chat, async () => {
  atBottom.value = true;
  await nextTick();
  toBottom();
});

watch(() => [conversation.value.messages.at(-1)?.id, draft.value?.text.length, draft.value?.steps.length, sends.value.length], async () => {
  if (atBottom.value) {
    await nextTick();
    toBottom();
  }
});

// the heights of messages are known only once drawn: a chat at its end stays at its end while they are measured
watch(() => virtualizer.value.getTotalSize(), () => {
  if (atBottom.value) {
    const el = list.value;
    if (el !== null) {
      el.scrollTop = el.scrollHeight;
    }
  }
});

onMounted(toBottom);

function imageOf(f: FileRef): string | null {
  // read the version so a picture that finished loading draws
  void props.images.version.value;
  return f.file !== null && isImage(f.name, f.mime) ? props.images.url(props.chat, f.file) : null;
}

async function copy(m: ChatMessage): Promise<void> {
  try {
    await navigator.clipboard.writeText(m.text);
    copied.value = m.id;
    setTimeout(() => { if (copied.value === m.id) copied.value = null; }, 1500);
  } catch {
    // no clipboard here (an insecure page, a denied permission): nothing to do
  }
}

function showQuoted(id: string): void {
  const at = messages.value.findIndex(m => m.id === id);
  if (at !== -1) {
    virtualizer.value.scrollToIndex(at, { align: 'center' });
  }
}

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
                <span class="font-medium">{{ nameOf(byId.get(m.replyTo!)!) }}</span> {{ short(byId.get(m.replyTo!)!.text) }}
              </template>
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
              <img v-if="imageOf(f) !== null" :src="imageOf(f) ?? undefined" :alt="f.name" class="max-h-80 max-w-full rounded" />
              <span v-else class="inline-flex max-w-full items-center gap-1 text-muted">
                <UIcon name="i-lucide-paperclip" class="shrink-0" />
                <span class="truncate">{{ f.name }}</span>
                <UButton v-if="download !== null && f.file !== null" size="xs" variant="link" @click="download(chat, f)">{{ t('download') }}</UButton>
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
          <p v-if="p.status === 'failed'" class="mt-1 flex flex-wrap items-center gap-2 text-xs text-error">
            <span>{{ p.error }}</span>
            <UButton size="xs" variant="link" data-retry @click="session.retry(p.clientId)">{{ t('retry') }}</UButton>
            <UButton size="xs" variant="link" color="neutral" @click="session.drop(p.clientId)">{{ t('discard') }}</UButton>
          </p>
        </div>
      </div>
      <p v-if="conversation.answer !== null" class="text-center text-sm" :class="conversation.answer.alert ? 'text-warning' : 'text-muted'">{{ conversation.answer.text }}</p>
    </div>
  </div>
</template>

