<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { hasFiles } from '../app/drop.js';
import { onWindowKey, onWindowPaste } from '../app/type-focus.js';
import UBadge from '@nuxt/ui/components/Badge.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import ConfirmDialog from '../chat/ConfirmDialog.vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { LOSS } from '../protocol/connection.js';
import './agent-words.js';
import { useSettings } from '../settings/index.js';
import type { SettingsStore, ShellMode } from '../settings/index.js';
import type { ConnectionState } from '../types.js';
import type { Session } from '../app/session.js';
import ContextMenu from './ContextMenu.vue';
import DictationControl from './DictationControl.vue';
import VoiceSettings from './VoiceSettings.vue';
import NextMessageSetting from './NextMessageSetting.vue';
import SettingsMenu from './SettingsMenu.vue';
import ViewSwitch from './ViewSwitch.vue';

// The frame of the client app: one header with the agent it is connected to and the state of the link, the view
// switch, the settings menu and signing out; below it the view (its own sidebar lists projects and chats). Signed out
// (the sign-in screen) the header keeps only the settings, so language and theme can be chosen before sign-in.
// spec: brief/client-app.md#язык-тема-и-вид
// spec: brief/client-app.md#вид-чат-и-вид-консоль — переключатель в шапке
const props = withDefaults(defineProps<{
  server?: string;
  state?: ConnectionState;
  /** false — the sign-in screen: only the header with the settings, the slot below it */
  signedIn?: boolean;
  /** the view shown now (v-model:mode); without it the shell starts from the view at start of the settings */
  mode?: ShellMode | undefined;
  store?: SettingsStore | undefined;
  /** leaves the app for a link after the person agrees: the menu of the right button opens links through it */
  openLink?: ((url: string) => void) | undefined;
  /** the session of the agent on screen: the switch of the voice input follows what it offers */
  session?: Session | null | undefined;
}>(), { server: '', state: 'idle', signedIn: true, mode: undefined, store: undefined, openLink: undefined, session: undefined });
const emit = defineEmits<{ signOut: []; 'update:mode': [mode: ShellMode] }>();

const settings = props.store ?? useSettings();
const current = ref<ShellMode>(props.mode ?? settings.state.view);
watch(() => props.mode, m => {
  if (m !== undefined) {
    current.value = m;
  }
});

function setMode(mode: ShellMode): void {
  current.value = mode;
  emit('update:mode', mode);
}

// Files dragged past the zones of a chat or a console: the page is not left for the file, and the cursor says no drop
// here. A zone that takes the files has already claimed the event (preventDefault) and is left alone.
// spec: brief/client-app.md#вид-чат (main repository) — вложения перетаскиванием
const refuseStray = (e: DragEvent): void => {
  if (!e.defaultPrevented && hasFiles(e.dataTransfer)) {
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'none';
  }
};
onMounted(() => {
  window.addEventListener('dragover', refuseStray);
  window.addEventListener('drop', refuseStray);
  // spec: brief/client-app.md#вид-консоль (main repository) — a key or a paste on no field goes to the active input
  window.addEventListener('keydown', onWindowKey);
  window.addEventListener('paste', onWindowPaste);
});
onUnmounted(() => {
  window.removeEventListener('dragover', refuseStray);
  window.removeEventListener('drop', refuseStray);
  window.removeEventListener('keydown', onWindowKey);
  window.removeEventListener('paste', onWindowPaste);
});

// Signing out asks first: the button stands beside the settings and is easy to hit by accident. An answer given after
// the app was signed out or moved to another agent would be about something else, so the question goes away.
// spec: brief/client-app.md#выход-из-приложения (main repository)
const leaving = ref(false);
watch(() => [props.signedIn, props.server], () => {
  leaving.value = false;
});
function leave(): void {
  leaving.value = false;
  emit('signOut');
}

// a word of the closed list only: whatever else stands in the detail is not shown
const loss = computed(() => (props.state === 'offline' ? LOSS.find(w => w === props.session?.agent.value.detail) ?? null : null));
const color = computed(() => (props.state === 'online' ? 'success' : props.state === 'refused' ? 'error' : props.state === 'pending' ? 'warning' : 'neutral'));
</script>

<template>
  <div class="flex h-dvh flex-col" data-shell>
    <!-- a phone is narrow: the buttons stand closer, so the last one is not cut off -->
    <header class="flex shrink-0 items-center gap-1 border-b border-default px-2 py-1.5 sm:gap-2 sm:px-3" data-shell-header>
      <span class="font-display text-sm text-highlighted">Mercurius</span>
      <template v-if="signedIn">
        <!-- the carrier may name the agent its own way (a switch of several agents on the desktop) -->
        <slot name="agent">
          <span class="hidden min-w-0 truncate text-xs text-muted md:inline" :title="server" data-shell-server>{{ server }}</span>
        </slot>
        <UBadge :color="color" variant="subtle" size="sm" class="shrink-0" data-shell-state>{{ t('state.' + state) }}<template v-if="loss !== null"> · {{ t('loss.' + loss) }}</template></UBadge>
      </template>
      <div class="flex-1" />
      <!-- the carrier's own buttons of this device beside the dictation (the access of the agent to this computer) -->
      <slot v-if="signedIn" name="device" />
      <DictationControl v-if="signedIn && session" :session="session" :settings="settings" />
      <ViewSwitch v-if="signedIn" :model-value="current" @update:model-value="setMode" />
      <SettingsMenu v-bind="store === undefined ? {} : { store }">
        <NextMessageSetting v-if="signedIn && session" :session="session" :settings="settings" />
        <VoiceSettings v-if="signedIn && session" :session="session" :settings="settings" />
        <!-- settings of the carrier (the tray, autostart on the desktop) under the shared ones -->
        <slot name="settings" />
      </SettingsMenu>
      <UButton v-if="signedIn" size="sm" variant="ghost" color="neutral" icon="i-lucide-log-out" :aria-label="t('signOut')" :title="t('signOut')" data-sign-out @click="leaving = true" />
    </header>
    <!-- clip, not hidden: a hidden overflow is still scrolled by scripts and focus, and the view slid under the header -->
    <main class="flex min-h-0 min-w-0 flex-1 flex-col" :class="signedIn ? 'overflow-clip' : 'overflow-y-auto'">
      <slot :mode="current" />
    </main>
    <ConfirmDialog
      :open="leaving"
      :title="t('signOut')"
      :text="fill('agents.leaveText', { name: server.replace(/^https?:\/\//, '') })"
      :action="t('signOut')"
      danger
      @confirm="leave"
      @cancel="leaving = false"
    />
    <ContextMenu v-if="signedIn" :open-link="openLink" />
  </div>
</template>
