<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { computed, onMounted, ref } from 'vue';
import { t } from '../i18n.js';
import type { BrowserAnswer, BrowserAsk } from '../protocol/index.js';
import './words.js';

// What a page asks the person who watches it: a dialog, a sign-in of HTTP, a file, a value of a list or a date. The
// windows a browser draws for these are in no picture, so the panel draws its own. The words of the page are text only,
// and it is said whose words they are. What is typed here goes to the page and stays nowhere.
// spec: brief/internet.md#окна-страницы-и-браузера (main repository)
const props = defineProps<{ ask: BrowserAsk; site: string; busy: boolean; /** the part of the files that went, null — none goes */ sent: number | null }>();
const emit = defineEmits<{ answer: [answer: BrowserAnswer]; files: [files: File[]]; stop: [] }>();

const root = ref<HTMLElement | null>(null);
const text = ref(props.ask.kind === 'dialog' || props.ask.kind === 'field' ? props.ask.value : '');
const user = ref('');
const password = ref('');
const picker = ref<HTMLInputElement | null>(null);

const from = computed(() => (props.ask.kind === 'auth' ? props.ask.origin : props.site));
const title = computed(() => {
  const ask = props.ask;
  return ask.kind === 'dialog' ? t(ask.type === 'beforeunload' ? 'browserTabs.ask.leave' : 'browserTabs.ask.says')
    : ask.kind === 'field' ? ask.label || t('browserTabs.ask.choose') : t('browserTabs.ask.' + ask.kind);
});
const options = computed(() => (props.ask.kind === 'field' && props.ask.type === 'select' ? props.ask.options : []));

function ok(): void {
  const ask = props.ask;
  if (ask.kind === 'file') {
    picker.value?.click();
  } else {
    emit('answer', { ok: true, ...(ask.kind === 'auth' ? { user: user.value, password: password.value } : ask.kind === 'field' ? { value: text.value } : ask.type === 'prompt' ? { text: text.value } : {}) });
  }
}
function picked(e: Event): void {
  const files = [...((e.target as HTMLInputElement).files ?? [])];
  if (files.length > 0) {
    emit('files', files);
  }
}
onMounted(() => (root.value?.querySelector<HTMLElement>('input:not([type=file]), [data-ask-current], [data-ask-ok]') ?? root.value)?.focus({ preventScroll: true }));
</script>

<template>
  <form
    ref="root" tabindex="-1" role="dialog" data-state="open" :aria-label="title" class="flex max-h-full w-[min(26rem,94%)] flex-col gap-2 overflow-auto rounded-lg border border-default bg-default p-3 text-sm shadow-xl outline-none" autocomplete="off"
    data-tab-ask :data-tab-ask-kind="ask.kind" @submit.prevent="ok" @keydown.stop @keydown.esc.prevent="emit('answer', { ok: false })"
  >
    <p class="font-medium">{{ title }}</p>
    <p v-if="from" class="truncate font-mono text-xs text-dimmed" :title="from">{{ from }}</p>
    <p v-if="ask.kind === 'dialog' && ask.message" class="max-h-48 overflow-auto break-words whitespace-pre-wrap" data-ask-message>{{ ask.message }}</p>
    <UInput v-if="ask.kind === 'dialog' && ask.type === 'prompt'" v-model="text" size="sm" :maxlength="4000" :aria-label="t('browserTabs.ask.answer')" data-ask-text />
    <template v-if="ask.kind === 'auth'">
      <p v-if="ask.realm" class="break-words text-muted">{{ ask.realm }}</p>
      <UInput v-model="user" size="sm" autocomplete="off" autocapitalize="off" :maxlength="500" :placeholder="t('browserTabs.ask.user')" :aria-label="t('browserTabs.ask.user')" data-ask-user />
      <UInput v-model="password" type="password" size="sm" autocomplete="off" :maxlength="1000" :placeholder="t('browserTabs.ask.password')" :aria-label="t('browserTabs.ask.password')" data-ask-password />
    </template>
    <ul v-if="options.length > 0" class="flex max-h-64 flex-col overflow-auto rounded border border-default" data-ask-options>
      <li v-for="o in options" :key="o.value">
        <button
          type="button" class="w-full cursor-pointer truncate px-2 py-1.5 text-start hover:bg-elevated focus-visible:bg-elevated disabled:cursor-default disabled:text-dimmed" :class="o.value === text ? 'bg-elevated font-medium' : ''"
          :disabled="o.disabled || busy" :data-ask-current="o.value === text ? '' : undefined" :data-ask-option="o.value" @click="emit('answer', { ok: true, value: o.value })"
        >
          {{ o.text || '—' }}
        </button>
      </li>
    </ul>
    <input
      v-else-if="ask.kind === 'field'" v-model="text" :type="ask.type" :min="ask.min || undefined" :max="ask.max || undefined" :step="ask.step || undefined" :aria-label="title"
      class="h-9 rounded border border-default bg-default px-2" data-ask-value
    >
    <input v-if="ask.kind === 'file'" ref="picker" type="file" class="hidden" :multiple="ask.multiple" :accept="ask.accept || undefined" data-ask-file @change="picked">
    <p v-if="sent !== null" class="text-xs text-muted" role="status">{{ t('browserTabs.ask.sending') }} {{ Math.round(sent * 100) }}%</p>
    <div class="flex justify-end gap-2">
      <UButton v-if="ask.kind !== 'dialog' || ask.type !== 'alert'" size="sm" color="neutral" variant="ghost" :label="t('browserTabs.ask.cancel')" data-ask-cancel @click="sent !== null ? emit('stop') : emit('answer', { ok: false })" />
      <UButton v-if="options.length === 0 && sent === null" type="submit" size="sm" :loading="busy" :label="t(ask.kind === 'file' ? 'browserTabs.ask.pick' : ask.kind === 'auth' ? 'browserTabs.ask.enter' : 'browserTabs.ask.ok')" data-ask-ok />
    </div>
  </form>
</template>
