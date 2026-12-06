<script setup lang="ts">
import { computed } from 'vue';
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import { t } from '../i18n.js';
import type { ConnectionState, View } from '../types.js';

// The frame of a signed-in client: where it is connected, its state, the sections and signing out.
const props = defineProps<{ server: string; state: ConnectionState; view: View }>();
const emit = defineEmits<{ select: [view: View]; signOut: [] }>();

const color = computed(() => (props.state === 'online' ? 'success' : props.state === 'refused' ? 'error' : 'neutral'));
const sections: { view: View; icon: string; label: string }[] = [
  { view: 'private', icon: 'i-lucide-message-circle', label: 'privateChat' },
  { view: 'chats', icon: 'i-lucide-messages-square', label: 'chats' },
  { view: 'projects', icon: 'i-lucide-folder', label: 'projects' },
];
</script>

<template>
  <!-- a narrow window (a phone, the Telegram Mini App) gets a top bar of icons; a wide one the side panel -->
  <div class="flex h-dvh flex-col sm:flex-row">
    <nav class="flex shrink-0 items-center gap-1 border-b border-default p-2 sm:w-56 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0 sm:p-3">
      <div class="mb-2 hidden truncate text-sm text-muted sm:block" :title="server">{{ server }}</div>
      <UBadge :color="color" variant="subtle" class="me-1 sm:me-0 sm:mb-3 sm:self-start">{{ t('state.' + state) }}</UBadge>
      <UButton v-for="s in sections" :key="s.view" :variant="view === s.view ? 'soft' : 'ghost'" :icon="s.icon" :aria-label="t(s.label)" @click="emit('select', s.view)"><span data-label class="hidden sm:inline">{{ t(s.label) }}</span></UButton>
      <div class="flex-1" />
      <UButton variant="ghost" color="neutral" icon="i-lucide-log-out" :aria-label="t('signOut')" @click="emit('signOut')"><span data-label class="hidden sm:inline">{{ t('signOut') }}</span></UButton>
    </nav>
    <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <slot />
    </main>
  </div>
</template>
