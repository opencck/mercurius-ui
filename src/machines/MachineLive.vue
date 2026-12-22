<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import USelect from '@nuxt/ui/components/Select.vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { MachineRow } from '../protocol/index.js';
import { createLive, createSpeaker, type LiveCalls, type LiveKind, type LiveState } from './live.js';
import './words.js';

// The screen of a machine live, with a choice of the monitor, and its sound with a choice of the source: the two go on
// and off apart, in one place. View only. It ends with this place, and by itself after half an hour.
// spec: brief/connections.md#живой-экран-и-звук (main repository)
const props = defineProps<{ session: Session; context: string; machine: MachineRow; first: LiveKind }>();
const emit = defineEmits<{ close: [] }>();

const calls: LiveCalls = {
  open: (kind, target) => props.session.machineWatchOpen(props.context, props.machine.id, kind, target),
  next: (watch, after) => props.session.machineWatchNext(watch, after),
  close: watch => props.session.machineWatchClose(watch),
};

const canvas = ref<HTMLCanvasElement | null>(null);
const seen = ref(false);
async function draw(jpeg: Uint8Array, width: number, height: number): Promise<void> {
  const image = await createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' })).catch(() => null);
  const at = canvas.value;
  if (image === null || at === null) {
    return;
  }
  if (at.width !== width || at.height !== height) {
    at.width = width;
    at.height = height;
  }
  at.getContext('2d')?.drawImage(image, 0, 0);
  image.close();
  seen.value = true;
}

const states = ref<Record<LiveKind, LiveState>>({ screen: { is: 'off' }, audio: { is: 'off' } });
const set = (kind: LiveKind) => (s: LiveState): void => {
  states.value = { ...states.value, [kind]: s };
};
const screenLive = createLive('screen', calls, { picture: (j, w, h) => void draw(j, w, h) }, set('screen'));
let speaker: ReturnType<typeof createSpeaker> | null = null;
const soundLive = createLive('audio', calls, { sound: pcm => speaker?.play(pcm) }, set('audio'));

const sources = computed<string[]>(() => props.machine.live.filter(l => l !== 'screen'));
const display = ref('1');
const displays = ref<{ label: string; value: string }[]>([]);
const source = ref<string>(props.machine.live.includes('system') && !props.machine.live.includes('mic') ? 'system' : sources.value[0] ?? 'mic');
const sourceItems = computed(() => sources.value.map(s => ({ label: t('machines.sound.' + s), value: s })));
const volume = ref(1);

const on = (kind: LiveKind): boolean => ['opening', 'asked', 'live'].includes(states.value[kind].is);
function toggle(kind: LiveKind): void {
  if (kind === 'screen') {
    if (on('screen')) {
      screenLive.stop();
      seen.value = false;
    } else {
      void screenLive.start(display.value);
    }
    return;
  }
  if (on('audio')) {
    soundLive.stop();
    speaker?.close();
    speaker = null;
    return;
  }
  speaker ??= createSpeaker();
  speaker.volume(volume.value);
  void soundLive.start(source.value);
}
function pickDisplay(v: string): void {
  display.value = v;
  if (on('screen')) {
    void screenLive.start(v);
  }
}
function pickSource(v: string): void {
  source.value = v;
  if (on('audio')) {
    void soundLive.start(v);
  }
}
function setVolume(e: Event): void {
  volume.value = Number((e.target as HTMLInputElement).value);
  speaker?.volume(volume.value);
}

/** What a view says of itself: nothing while it goes on. */
function said(kind: LiveKind): string {
  const s = states.value[kind];
  if (s.is === 'asked') {
    return t('machines.live.asked');
  }
  if (s.is === 'opening') {
    return t('machines.live.opening');
  }
  if (s.is !== 'ended') {
    return '';
  }
  const known = ['right', 'time', 'broken', 'gone', 'replaced', 'closed', 'forbidden', 'not_found', 'limit'];
  return known.includes(s.why) ? t('machines.live.why.' + s.why) : t('machines.live.over') + ': ' + s.why.replace(/^machine: /, '');
}

// the other button of the machine pressed while this place is open: the sound joins the screen, or the screen the sound
watch(() => props.first, (kind) => {
  if (!on(kind)) {
    toggle(kind);
  }
});

/** The monitors are told only to who may see them: read when the screen goes on, so after the word of the holder. */
async function readDisplays(): Promise<void> {
  if (displays.value.length === 0) {
    const got = await props.session.machineDisplays(props.context, props.machine.id);
    if (!('error' in got)) {
      displays.value = got.displays.map(d => ({ value: String(d.n), label: `${d.n}: ${d.w}×${d.h}${d.primary ? ' · ' + t('machines.live.primary') : ''}` }));
    }
  }
}
watch(() => states.value.screen.is === 'live', (live) => {
  if (live) {
    void readDisplays();
  }
});
onMounted(() => toggle(props.first));
onUnmounted(() => {
  screenLive.stop();
  soundLive.stop();
  speaker?.close();
});
</script>

<template>
  <section class="flex min-w-0 flex-col gap-2 border-t border-default pt-2" :aria-label="machine.name" data-machine-live>
    <div class="flex flex-wrap items-center gap-2">
      <template v-if="machine.live.includes('screen')">
        <UButton size="xs" :color="on('screen') ? 'error' : 'primary'" variant="soft" :icon="on('screen') ? 'i-lucide-monitor-off' : 'i-lucide-monitor-play'" data-live-screen @click="toggle('screen')">
          {{ on('screen') ? t('machines.live.stopScreen') : t('machines.live.screen') }}
        </UButton>
        <USelect v-if="displays.length > 1" :model-value="display" :items="displays" size="xs" :aria-label="t('machines.live.display')" data-live-display @update:model-value="pickDisplay(String($event))" />
      </template>
      <template v-if="sources.length > 0">
        <UButton size="xs" :color="on('audio') ? 'error' : 'primary'" variant="soft" :icon="on('audio') ? 'i-lucide-volume-off' : 'i-lucide-volume-2'" data-live-sound @click="toggle('audio')">
          {{ on('audio') ? t('machines.live.stopSound') : t('machines.live.sound') }}
        </UButton>
        <USelect v-if="sourceItems.length > 1" :model-value="source" :items="sourceItems" size="xs" :aria-label="t('machines.live.source')" data-live-source @update:model-value="pickSource(String($event))" />
        <input v-if="on('audio')" type="range" min="0" max="1" step="0.05" :value="volume" class="w-20" :aria-label="t('machines.live.volume')" @input="setVolume">
      </template>
      <span class="flex-1" />
      <UButton v-if="seen" size="xs" color="neutral" variant="ghost" icon="i-lucide-maximize" :title="t('machines.live.full')" :aria-label="t('machines.live.full')" @click="void canvas?.requestFullscreen()" />
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :title="t('machines.live.close')" :aria-label="t('machines.live.close')" data-live-close @click="emit('close')" />
    </div>
    <p v-if="said('screen')" class="text-sm text-muted" role="status" data-live-said="screen">{{ t('machines.live.screen') }}: {{ said('screen') }}</p>
    <p v-if="said('audio')" class="text-sm text-muted" role="status" data-live-said="audio">{{ t('machines.live.sound') }}: {{ said('audio') }}</p>
    <canvas v-show="seen" ref="canvas" class="h-auto w-full max-w-full rounded bg-black object-contain" />
  </section>
</template>
