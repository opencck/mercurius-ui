<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import { t } from '../i18n.js';
import { useSettings } from '../settings/index.js';
import type { SettingsStore, ViewKind } from '../settings/index.js';
import type { ConnectionState, View } from '../types.js';
import SettingsMenu from './SettingsMenu.vue';
import ViewSwitch from './ViewSwitch.vue';

// The frame of the client app: a header with the view switch and the settings menu, then — once signed in — where
// it is connected, its state, the sections and signing out. Signed out (the sign-in screen) it keeps only the header
// with the settings, so language and theme can be chosen before sign-in.
// spec: brief/client-app.md#язык-тема-и-вид
// spec: brief/client-app.md#вид-чат-и-вид-консоль — переключатель в шапке
const props = withDefaults(defineProps<{
  server?: string;
  state?: ConnectionState;
  view?: View;
  /** false — the sign-in screen: only the header with the settings, the slot below it */
  signedIn?: boolean;
  /** the view shown now (v-model:mode); without it the shell starts from the view at start of the settings */
  mode?: ViewKind | undefined;
  store?: SettingsStore | undefined;
}>(), { server: '', state: 'idle', view: 'private', signedIn: true, mode: undefined, store: undefined });
const emit = defineEmits<{ select: [view: View]; signOut: []; 'update:mode': [mode: ViewKind] }>();

const settings = props.store ?? useSettings();
const current = ref<ViewKind>(props.mode ?? settings.state.view);
watch(() => props.mode, m => {
  if (m !== undefined) {
    current.value = m;
  }
});

function setMode(mode: ViewKind): void {
  current.value = mode;
  emit('update:mode', mode);
}

const color = computed(() => (props.state === 'online' ? 'success' : props.state === 'refused' ? 'error' : props.state === 'pending' ? 'warning' : 'neutral'));
const sections: { view: View; icon: string; label: string }[] = [
  { view: 'private', icon: 'i-lucide-message-circle', label: 'privateChat' },
  { view: 'chats', icon: 'i-lucide-messages-square', label: 'chats' },
  { view: 'projects', icon: 'i-lucide-folder', label: 'projects' },
];
</script>

<template>
  <div class="flex h-dvh flex-col">
    <header class="flex shrink-0 items-center gap-2 border-b border-default px-3 py-1.5" data-shell-header>
      <span class="font-display text-sm text-highlighted">Mercurius</span>
      <div class="flex-1" />
      <ViewSwitch v-if="signedIn" :model-value="current" @update:model-value="setMode" />
      <SettingsMenu v-bind="store === undefined ? {} : { store }" />
    </header>
    <!-- a narrow window (a phone, the Telegram Mini App) gets a top bar of icons; a wide one the side panel -->
    <div class="flex min-h-0 flex-1 flex-col sm:flex-row">
      <nav v-if="signedIn" class="flex shrink-0 items-center gap-1 border-b border-default p-2 sm:w-56 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0 sm:p-3">
        <div class="mb-2 hidden truncate text-sm text-muted sm:block" :title="server">{{ server }}</div>
        <UBadge :color="color" variant="subtle" class="me-1 sm:me-0 sm:mb-3 sm:self-start">{{ t('state.' + state) }}</UBadge>
        <UButton v-for="s in sections" :key="s.view" :variant="view === s.view ? 'soft' : 'ghost'" :icon="s.icon" :aria-label="t(s.label)" @click="emit('select', s.view)"><span data-label class="hidden sm:inline">{{ t(s.label) }}</span></UButton>
        <div class="flex-1" />
        <UButton variant="ghost" color="neutral" icon="i-lucide-log-out" :aria-label="t('signOut')" @click="emit('signOut')"><span data-label class="hidden sm:inline">{{ t('signOut') }}</span></UButton>
      </nav>
      <main class="flex min-h-0 min-w-0 flex-1 flex-col" :class="signedIn ? 'overflow-hidden' : 'overflow-y-auto'">
        <slot :mode="current" />
      </main>
    </div>
  </div>
</template>
