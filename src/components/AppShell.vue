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
  <div class="flex h-screen">
    <nav class="flex w-56 shrink-0 flex-col gap-1 border-r border-default p-3">
      <div class="mb-2 truncate text-sm text-muted" :title="server">{{ server }}</div>
      <UBadge :color="color" variant="subtle" class="mb-3 self-start">{{ t('state.' + state) }}</UBadge>
      <UButton v-for="s in sections" :key="s.view" :variant="view === s.view ? 'soft' : 'ghost'" :icon="s.icon" @click="emit('select', s.view)">{{ t(s.label) }}</UButton>
      <div class="flex-1" />
      <UButton variant="ghost" color="neutral" icon="i-lucide-log-out" @click="emit('signOut')">{{ t('signOut') }}</UButton>
    </nav>
    <main class="flex min-w-0 flex-1 flex-col">
      <slot />
    </main>
  </div>
</template>
