<script setup lang="ts">
import USwitch from '@nuxt/ui/components/Switch.vue';
import { NOTICE_SETTINGS, type NoticeKind } from '../app/notices.js';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';

// What the system tells while the window is away, a switch for each kind; kept on the device. The carrier shows it where
// it can show notifications, with its own switch of all of them in the slot.
// spec: brief/client-app.md#уведомления-и-отметки (main repository)
defineProps<{ settings: SettingsStore }>();
const kinds = Object.keys(NOTICE_SETTINGS) as NoticeKind[];
</script>

<template>
  <section class="flex flex-col gap-1.5" aria-labelledby="m-settings-notices" data-notice-settings>
    <span id="m-settings-notices" class="text-xs text-muted">{{ t('notices.title') }}</span>
    <slot />
    <label v-for="kind in kinds" :key="kind" class="flex items-center gap-2 text-xs text-muted" :data-notice-kind="kind">
      <USwitch
        :model-value="settings.state[NOTICE_SETTINGS[kind]] === 'on'" size="sm" :aria-label="t('notices.' + kind)"
        @update:model-value="settings.set(NOTICE_SETTINGS[kind], $event ? 'on' : 'off')"
      />
      <span>{{ t('notices.' + kind) }}</span>
    </label>
  </section>
</template>
