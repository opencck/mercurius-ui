<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { computed, ref } from 'vue';
import type { Session } from '../app/session.js';
import { MARK_ICONS, chatsOfProject, markOf } from '../app/sidebar.js';
import PickList from '../components/PickList.vue';
import type { PickItem, PickSection } from '../components/pick.js';
import { t } from '../i18n.js';
import { own, personalChat } from '../state/index.js';
import './words.js';

// The chats of the project of the console view: closing a console only takes it off the layout, and from here any chat
// opens again or, when it is open, comes to the front. The private chat with the agent — the main one, its notices
// come there — is first; then the chats others write in too: shared ones and the places of messengers, told apart by
// the mark; then the member's own consoles. Each says whether it is open, its unread, a working agent and a turn that waits for a decision.
// spec: brief/client-app.md#вид-консоль (main repository) — меню чатов
const props = defineProps<{ session: Session; project: number | null; /** the chats that have a console now */ opened: ReadonlySet<string> }>();
const emit = defineEmits<{ pick: [chat: string] }>();

const open = ref(false);
const agent = computed(() => props.session.agent.value);
const chats = computed(() => chatsOfProject(agent.value, props.project));
const unread = computed(() => chats.value.reduce((n, c) => n + c.unread, 0));
const sections = computed((): PickSection[] => {
  const state = (chat: string) => {
    const status = own(agent.value.conversations, chat)?.status;
    return { working: status === 'working', asks: status === 'waiting', dot: props.opened.has(chat) };
  };
  const personal: PickItem[] = [];
  const shared: PickItem[] = [];
  const consoles: PickItem[] = [];
  if (props.project === null && agent.value.member !== null) {
    const id = personalChat(agent.value.member.id);
    personal.push({ id, label: t('kind.personal'), icon: MARK_ICONS.personal, ...state(id) });
  }
  for (const c of chats.value) {
    const mark = markOf(c);
    const row = { id: c.id, label: c.title, icon: MARK_ICONS[mark], unread: c.unread, ...state(c.id) };
    if (c.kind === 'private') {
      consoles.push(row);
    } else {
      shared.push({ ...row, detail: t('kind.' + mark) });
    }
  }
  return [
    { title: t('console.chatsPersonal'), items: personal },
    { title: t('console.chatsShared'), items: shared },
    { title: t('console.chatsOwn'), items: consoles },
  ];
});

function pick(chat: string): void {
  open.value = false;
  emit('pick', chat);
}
</script>

<template>
  <UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }">
    <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-messages-square" trailing-icon="i-lucide-chevron-down" :title="t('console.chatsHint')" data-console-chats>
      {{ t('chats') }}<span v-if="unread > 0" class="rounded bg-primary/20 px-1 text-xs" data-console-chats-unread>{{ unread >= 99 ? '99+' : unread }}</span>
    </UButton>
    <template #content>
      <PickList name="chats" :sections="sections" :placeholder="t('console.findChat')" :dot-hint="t('console.isOpen')" @pick="pick" />
    </template>
  </UPopover>
</template>
