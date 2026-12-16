<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UPopover from '@nuxt/ui/components/Popover.vue';
import { t } from '../i18n.js';
import type { SettingsStore } from '../settings/index.js';
import SettingsPanel from './SettingsPanel.vue';

// The settings button of the header: a popover with the language, the theme and the palette of the console.
defineProps<{ store?: SettingsStore }>();
</script>

<template>
  <UPopover>
    <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-settings" :aria-label="t('settings')" data-settings-button />
    <template #content>
      <SettingsPanel v-bind="store === undefined ? {} : { store }">
        <slot />
      </SettingsPanel>
    </template>
  </UPopover>
</template>
