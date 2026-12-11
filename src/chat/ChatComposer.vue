<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import UTextarea from '@nuxt/ui/components/Textarea.vue';
import { computed, ref, watch } from 'vue';
import type { Drafts } from '../app/drafts.js';
import { MAX_UPLOAD, type Attachment, type Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { ChatItem, ChatMessage, Command } from '../protocol/index.js';
import { emptyConversation, liveStream, own } from '../state/index.js';
import { fill } from './words.js';

// The input of a chat: several lines (Enter sends, Shift+Enter breaks the line), the commands of the member after
// "/", files chosen, dropped or pasted, a reply to a message, the stop of a running turn, a draft kept per chat. In a
// place of a messenger it says where the message goes.
// spec: brief/client-app.md#вид-чат-и-вид-консоль (main repository) — ввод
const props = defineProps<{
  session: Session;
  chat: string;
  item: ChatItem | null;
  replyTo: ChatMessage | null;
  drafts: Drafts;
}>();
const emit = defineEmits<{ clearReply: [] }>();

const MAX_SUGGESTIONS = 8;

const agent = computed(() => props.session.agent.value);
const online = computed(() => agent.value.connection === 'online');
const conversation = computed(() => own(agent.value.conversations, props.chat) ?? emptyConversation(props.chat));
const working = computed(() => liveStream(conversation.value) !== null || conversation.value.status === 'working');
const maxFiles = computed(() => agent.value.limits?.files ?? 10);

const text = ref(props.drafts.get(props.chat));
const files = ref<Attachment[]>([]);
const problem = ref('');
const sending = ref(false);
const dragging = ref(false);
const picker = ref<HTMLInputElement | null>(null);
const commands = ref<Command[]>([]);
const chosen = ref(0);

watch(() => props.chat, (chat, before) => {
  props.drafts.set(before, text.value);
  text.value = props.drafts.get(chat);
  files.value = [];
  problem.value = '';
  sending.value = false;
});
watch(text, (v) => props.drafts.set(props.chat, v));

const suggestions = computed(() => {
  const v = text.value;
  if (!v.startsWith('/') || /\s/.test(v)) {
    return [];
  }
  return commands.value.filter(c => c.name.startsWith(v.toLowerCase())).slice(0, MAX_SUGGESTIONS);
});
watch(() => text.value.startsWith('/'), async (slash) => {
  if (slash && commands.value.length === 0) {
    commands.value = await props.session.commands();
  }
});
watch(suggestions, () => { chosen.value = 0; });

const place = computed(() => (props.item?.kind === 'place' ? props.item.messenger ?? '' : null));
const canSend = computed(() => (text.value.trim() !== '' || files.value.length > 0) && !sending.value && (files.value.length === 0 || online.value));

function take(list: FileList | File[] | null | undefined): void {
  if (!props.session.canAttach || list === null || list === undefined) {
    return;
  }
  problem.value = '';
  for (const f of Array.from(list)) {
    if (files.value.length >= maxFiles.value) {
      problem.value = fill('tooManyFiles', { n: maxFiles.value });
      break;
    }
    if (f.size > MAX_UPLOAD || f.size === 0) {
      problem.value = fill('fileTooBig', { name: f.name });
      continue;
    }
    files.value = [...files.value, { name: f.name, size: f.size, type: f.type, blob: f }];
  }
}

function choose(c: Command): void {
  text.value = c.name + ' ';
}

async function submit(): Promise<void> {
  if (!canSend.value) {
    return;
  }
  const chat = props.chat;
  sending.value = true;
  const sent = await props.session.send(chat, text.value, {
    ...(files.value.length > 0 ? { files: files.value } : {}),
    ...(props.replyTo === null ? {} : { replyTo: props.replyTo.id }),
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
    text.value = '';
    files.value = [];
    emit('clearReply');
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.isComposing) {
    return;
  }
  const list = suggestions.value;
  if (list.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    chosen.value = (chosen.value + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
  } else if (list.length > 0 && e.key === 'Tab') {
    e.preventDefault();
    choose(list[chosen.value]!);
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (list.length > 0 && list[chosen.value]!.name !== text.value.trim()) {
      choose(list[chosen.value]!);
    } else {
      void submit();
    }
  } else if (e.key === 'Escape') {
    if (props.replyTo !== null) {
      emit('clearReply');
    } else if (working.value) {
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

function onDrop(e: DragEvent): void {
  dragging.value = false;
  take(e.dataTransfer?.files);
}

function onPick(e: Event): void {
  take((e.target as HTMLInputElement).files);
  (e.target as HTMLInputElement).value = '';
}
</script>

<template>
  <div
    class="relative shrink-0 border-t border-default p-3"
    data-composer
    @dragover.prevent="dragging = session.canAttach"
    @dragleave="dragging = false"
    @drop.prevent="onDrop"
  >
    <div class="mx-auto max-w-3xl">
      <div v-if="dragging" class="pointer-events-none absolute inset-1 z-10 flex items-center justify-center rounded border-2 border-dashed border-primary bg-default/80 text-sm">{{ t('dropHere') }}</div>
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
        <span class="min-w-0 flex-1 truncate">{{ fill('replyTo', { name: replyTo.name || 'Mercurius' }) }}: {{ replyTo.text }}</span>
        <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('cancel')" @click="emit('clearReply')" />
      </div>
      <ul v-if="files.length > 0" class="mb-2 flex flex-wrap gap-2" data-attachments>
        <li v-for="(f, i) in files" :key="i" class="flex max-w-full items-center gap-1 rounded bg-elevated px-2 py-1 text-xs">
          <UIcon name="i-lucide-paperclip" class="shrink-0" />
          <span class="truncate">{{ f.name }}</span>
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="fill('removeFile', { name: f.name })" @click="files = files.filter((_, j) => j !== i)" />
        </li>
      </ul>
      <p v-if="problem !== ''" class="mb-2 text-xs text-error" data-problem>{{ problem }}</p>
      <p v-if="place !== null" class="mb-2 text-xs text-muted" data-to-messenger>{{ fill('toMessenger', { messenger: t('kind.' + (place === 'telegram' || place === 'slack' ? place : 'place')) }) }}</p>
      <form class="flex items-end gap-2" @submit.prevent="submit">
        <input ref="picker" type="file" multiple class="hidden" @change="onPick" />
        <UButton v-if="session.canAttach" color="neutral" variant="ghost" icon="i-lucide-paperclip" :aria-label="t('attach')" :disabled="!online" data-attach @click="picker?.click()" />
        <UTextarea v-model="text" :rows="1" autoresize :maxrows="10" :placeholder="t('write')" class="flex-1" data-input @keydown="onKey" @paste="onPaste" />
        <UButton v-if="working" color="error" variant="soft" icon="i-lucide-square" :disabled="!online" :aria-label="t('stop')" data-stop @click="session.stopRun(chat)" />
        <UButton type="submit" icon="i-lucide-send" :disabled="!canSend" :loading="sending" :aria-label="t('send')" data-send />
      </form>
    </div>
  </div>
</template>
