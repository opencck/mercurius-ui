<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UFieldGroup from '@nuxt/ui/components/FieldGroup.vue';
import { LANGS, t } from '../i18n.js';
import { PALETTES, THEMES, useSettings } from '../settings/index.js';
import type { Settings, SettingsStore } from '../settings/index.js';

// Language, theme, the palette of the console and the suggestion of the next message: each choice applies at once and is remembered on the device.
// spec: brief/client-app.md#язык-тема-и-вид
const props = defineProps<{ store?: SettingsStore }>();
const settings = props.store ?? useSettings();

type Row = { [K in keyof Settings]: { key: K; label: string; options: readonly Settings[K][]; word: (v: Settings[K]) => string } }[keyof Settings];

const rows: Row[] = [
  { key: 'lang', label: 'settings.lang', options: LANGS, word: v => t('lang.' + v) },
  { key: 'theme', label: 'settings.theme', options: THEMES, word: v => t('theme.' + v) },
  { key: 'palette', label: 'settings.palette', options: PALETTES, word: v => t('palette.' + v) },
  { key: 'nextMessage', label: 'settings.nextMessage', options: ['on', 'off'], word: v => t('settings.' + v) },
];

function choose(row: Row, value: string): void {
  // the options of a row are its own values; set checks them again
  settings.set(row.key, value);
}
</script>

<template>
  <div class="flex flex-col gap-3 p-3" data-settings-panel>
    <div v-for="row in rows" :key="row.key" class="flex flex-col gap-1">
      <span :id="'m-settings-' + row.key" class="text-xs text-muted">{{ t(row.label) }}</span>
      <UFieldGroup role="group" :aria-labelledby="'m-settings-' + row.key">
        <UButton
          v-for="v in row.options" :key="v" size="sm" color="neutral"
          :variant="settings.state[row.key] === v ? 'soft' : 'ghost'"
          :aria-pressed="settings.state[row.key] === v" :data-setting="row.key" :data-value="v"
          @click="choose(row, v)"
        >
          {{ row.word(v as never) }}
        </UButton>
      </UFieldGroup>
    </div>
    <slot />
  </div>
</template>
