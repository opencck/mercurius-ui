<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { computed, onUnmounted, ref } from 'vue';
import { comboLabel, comboOf, comboParts, FIXED_KEYS, HOTKEY_ACTIONS, isMac, refusal, useHotkeys } from '../app/hotkeys.js';
import type { HotkeyAction, HotkeyGroup, HotkeyId, Hotkeys } from '../app/hotkeys.js';
import { t } from '../i18n.js';
import { matchesParts } from '../chat/model-filter.js';
import './hotkeys-words.js';

// The keys of the app on this device: what each does, the key it has, and a way to change it — press «Change», then
// the keys. While a key is taken, no other handler of the app sees the press. A key another action of the same view
// holds is given only after a yes; a key that would be typing, or that the input edits text with, is refused. The keys of the input are shown and not
// changed.
// spec: brief/client-app.md#горячие-клавиши (main repository)
// `platform` says how the keys are written; by default as this machine writes them
const props = defineProps<{ keys?: Hotkeys; platform?: 'mac' | 'other' }>();
const keys = props.keys ?? useHotkeys();
const mac = props.platform === undefined ? isMac() : props.platform === 'mac';

const GROUPS: readonly HotkeyGroup[] = ['console', 'manage'];
const query = ref('');
const nameOf = (id: string): string => t('hotkeys.action.' + id);
const shown = (a: HotkeyAction): boolean => matchesParts(query.value, `${nameOf(a.id)} ${keys.combos(a.id).map(c => comboLabel(c, false) + ' ' + comboLabel(c, mac)).join(' ')}`);
const groups = computed(() => GROUPS.map(g => ({ id: g, actions: HOTKEY_ACTIONS.filter(a => a.group === g && shown(a)) })).filter(g => g.actions.length > 0));
const fixed = computed(() => FIXED_KEYS.filter(f => matchesParts(query.value, `${t('hotkeys.fixed.' + f.id)} ${f.keys.map(c => comboLabel(c, false)).join(' ')}`)));

/** the action whose key is being taken */
const recording = ref<HotkeyId | null>(null);
const unusable = ref<'typing' | 'editing' | null>(null);
/** a key pressed that another action holds: it waits for a yes */
const taken = ref<{ combo: string; holder: HotkeyId } | null>(null);

function onPress(e: KeyboardEvent): void {
  // the press is the new key, not an action of the app
  e.preventDefault();
  e.stopImmediatePropagation();
  const id = recording.value;
  if (id === null) {
    return;
  }
  if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
    stop();
    return;
  }
  const combo = comboOf(e);
  if (combo === null) {
    return;
  }
  unusable.value = refusal(combo);
  if (unusable.value !== null) {
    return;
  }
  const holder = keys.holder(combo, id);
  if (holder !== null) {
    taken.value = { combo, holder };
    window.removeEventListener('keydown', onPress, true);
    return;
  }
  keys.set(id, combo);
  stop();
}

function record(id: HotkeyId): void {
  stop();
  recording.value = id;
  window.addEventListener('keydown', onPress, true);
}

function stop(): void {
  window.removeEventListener('keydown', onPress, true);
  recording.value = null;
  unusable.value = null;
  taken.value = null;
}

function replace(): void {
  if (recording.value !== null && taken.value !== null) {
    keys.set(recording.value, taken.value.combo);
  }
  stop();
}

onUnmounted(stop);
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-4" data-hotkeys>
    <p class="text-sm text-muted">{{ t('hotkeys.intro') }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <UInput v-model="query" class="min-w-0 flex-1" size="sm" icon="i-lucide-search" :placeholder="t('hotkeys.filter')" :aria-label="t('hotkeys.filter')" data-hotkeys-filter />
      <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-rotate-ccw" :disabled="!keys.changed()" data-hotkeys-reset @click="stop(); keys.reset()">{{ t('hotkeys.resetAll') }}</UButton>
    </div>
    <p v-if="groups.length === 0 && fixed.length === 0" class="text-sm text-muted" data-hotkeys-none>{{ t('hotkeys.none') }}</p>

    <section v-for="g in groups" :key="g.id" :aria-label="t('hotkeys.group.' + g.id)" :data-hotkeys-group="g.id">
      <h3 class="mb-1 text-xs font-medium text-dimmed uppercase">{{ t('hotkeys.group.' + g.id) }}</h3>
      <ul class="divide-y divide-default rounded border border-default">
        <li v-for="a in g.actions" :key="a.id" class="group flex flex-col gap-1.5 px-3 py-2" :class="recording === a.id ? 'bg-elevated' : ''" :data-hotkey="a.id">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="min-w-0 flex-1 basis-48 text-sm text-highlighted">
              {{ nameOf(a.id) }}
              <span v-if="keys.changed(a.id)" class="ms-1 rounded bg-primary/15 px-1 text-xs text-primary" data-hotkey-changed>{{ t('hotkeys.changed') }}</span>
            </span>
            <span v-if="recording === a.id && taken === null" class="flex items-center gap-2 text-sm text-primary" role="status" data-hotkey-recording>
              <span class="size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />{{ t('hotkeys.press') }}
              <span class="text-xs text-dimmed">{{ t('hotkeys.cancelHint') }}</span>
            </span>
            <span v-else class="flex flex-wrap items-center gap-1.5">
              <template v-for="(c, i) in keys.combos(a.id)" :key="c">
                <span v-if="i > 0" class="text-xs text-dimmed">{{ t('hotkeys.or') }}</span>
                <span class="flex items-center gap-0.5" data-hotkey-combo>
                  <kbd v-for="(part, j) in comboParts(c, mac)" :key="j" class="min-w-6 rounded border border-default bg-elevated px-1.5 py-0.5 text-center font-mono text-xs text-highlighted">{{ part }}</kbd>
                </span>
              </template>
              <span v-if="keys.combos(a.id).length === 0" class="text-xs text-dimmed" data-hotkey-none>{{ t('hotkeys.noKey') }}</span>
            </span>
            <span class="flex items-center gap-0.5">
              <UButton v-if="recording === a.id" size="xs" color="neutral" variant="ghost" data-hotkey-cancel @click="stop">{{ t('hotkeys.cancel') }}</UButton>
              <template v-else>
                <UButton size="xs" color="neutral" variant="outline" data-hotkey-change @click="record(a.id)">{{ t('hotkeys.change') }}</UButton>
                <UButton
                  v-if="keys.combos(a.id).length > 0" size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('hotkeys.clear')" :title="t('hotkeys.clear')"
                  data-hotkey-clear @click="keys.set(a.id, null)"
                />
                <UButton
                  v-if="keys.changed(a.id)" size="xs" color="neutral" variant="ghost" icon="i-lucide-rotate-ccw" :aria-label="t('hotkeys.reset')" :title="t('hotkeys.reset')"
                  data-hotkey-reset @click="keys.reset(a.id)"
                />
              </template>
            </span>
          </div>
          <p v-if="recording === a.id && unusable !== null && taken === null" class="text-xs text-warning" role="alert" :data-hotkey-unusable="unusable">{{ t('hotkeys.unusable.' + unusable) }}</p>
          <div v-if="recording === a.id && taken !== null" class="flex flex-wrap items-center gap-2 text-xs text-warning" role="alert" data-hotkey-taken>
            <span class="flex items-center gap-0.5">
              <kbd v-for="(part, j) in comboParts(taken.combo, mac)" :key="j" class="rounded border border-warning/40 px-1.5 py-0.5 font-mono">{{ part }}</kbd>
            </span>
            <span>{{ t('hotkeys.taken') }} «{{ nameOf(taken.holder) }}»</span>
            <UButton size="xs" color="warning" variant="soft" data-hotkey-replace @click="replace">{{ t('hotkeys.replace') }}</UButton>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="fixed.length > 0" :aria-label="t('hotkeys.group.fixed')" data-hotkeys-fixed>
      <h3 class="mb-1 text-xs font-medium text-dimmed uppercase">{{ t('hotkeys.group.fixed') }}</h3>
      <p class="mb-1 text-xs text-dimmed">{{ t('hotkeys.fixedHint') }}</p>
      <ul class="divide-y divide-default rounded border border-default">
        <li v-for="f in fixed" :key="f.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          <span class="min-w-0 flex-1 basis-48 text-sm text-muted">{{ t('hotkeys.fixed.' + f.id) }}</span>
          <span class="flex flex-wrap items-center gap-1.5">
            <span v-for="c in f.keys" :key="c" class="flex items-center gap-0.5">
              <kbd v-for="(part, j) in comboParts(c, mac)" :key="j" class="min-w-6 rounded border border-default px-1.5 py-0.5 text-center font-mono text-xs text-muted">{{ part }}</kbd>
            </span>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
