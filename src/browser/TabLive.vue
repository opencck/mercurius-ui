<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { copyText } from '../app/copy.js';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import { chatOfTab } from '../panes/panes.js';
import type { BrowserAnswer, BrowserAt, BrowserEvent, BrowserLive, FileRef } from '../protocol/index.js';
import { createFrames } from './frames.js';
import { addressOf, changeEvents, createSender, keyDeed, modsOf, pointOf, textEvents, wheelOf } from './input.js';
import TabAsk from './TabAsk.vue';
import './words.js';

// A tab of the agent's browser as it is now, and a person acts in it beside the agent: the first press on the picture
// takes the control, and presses, keys, texts, the wheel and touches go to the page. A field nobody sees holds the
// keyboard, so the keyboard of a phone and an input method work too. Around the picture: the address, the windows of the
// tab, what the page asks, a file it downloaded, who else watches.
// spec: brief/internet.md#управление-вкладкой (main repository)
const props = defineProps<{ session: Session; at: BrowserAt; download?: ((chat: string, file: FileRef) => void) | null | undefined }>();
const emit = defineEmits<{ gone: [] }>();

const picture = ref<string | null>(null);
const state = ref<BrowserLive | null>(null);
const trouble = ref('');
const told = ref<{ ok: boolean; text: string } | null>(null);
const control = ref(false);
const root = ref<HTMLElement | null>(null);
const view = ref<HTMLElement | null>(null);
const sheet = ref<HTMLElement | null>(null);
const keys = ref<HTMLTextAreaElement | null>(null);
const focused = ref(false);
const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

const panel = Math.random().toString(36).slice(2, 12);
const at = { ...props.at };
let frames: { stop(): void } | null = null;
function watchTab(): void {
  frames?.stop();
  frames = createFrames((after, hash, wait) => props.session.browserFrame(at, panel, control.value, after, hash, wait), {
    picture: (jpeg) => { picture.value = 'data:image/jpeg;base64,' + jpeg; },
    state: (s) => { state.value = s; },
    said(text, gone) {
      trouble.value = text;
      if (gone) {
        emit('gone');
      }
    },
  });
}
const sender = createSender(async (events) => {
  const got = await props.session.browserInput(at, events);
  if (!got.ok) {
    told.value = got;
  }
});
const send = (events: BrowserEvent[]): void => sender.send(events);

/** The page waits for answers of a person only while one holds the control: the server learns it with the next call. */
function take(on: boolean): void {
  if (control.value !== on) {
    control.value = on;
    watchTab();
  }
  if (on) {
    keys.value?.focus({ preventScroll: true });
  } else {
    release();
    keys.value?.blur();
  }
}

async function say(work: Promise<{ ok: boolean; text: string }>): Promise<boolean> {
  const got = await work;
  told.value = got.ok ? null : got;
  return got.ok;
}

// --- the mouse

let drag = false;
let button: 'left' | 'right' = 'left';
const boxOf = () => sheet.value!.getBoundingClientRect();
function mouse(e: MouseEvent, kind: 'move' | 'down' | 'up', clamp = false): boolean {
  const p = pointOf(boxOf(), e.clientX, e.clientY, clamp);
  if (p !== null) {
    send([{ type: 'mouse', kind, ...p, mods: modsOf(e), ...(kind === 'move' ? {} : { button, clicks: Math.min(3, Math.max(1, e.detail)) }) }]);
  }
  return p !== null;
}
function onDown(e: MouseEvent): void {
  if (state.value?.ask != null || (e.button !== 0 && e.button !== 2)) {
    return;
  }
  e.preventDefault();
  take(true);
  button = e.button === 2 ? 'right' : 'left';
  drag = mouse(e, 'down');
}
function onMove(e: MouseEvent): void {
  if (control.value && (drag || e.currentTarget === view.value)) {
    mouse(e, 'move', drag);
  }
}
function onUp(e: MouseEvent): void {
  if (drag) {
    drag = false;
    mouse(e, 'up', true);
  }
}
/** a drag that left the picture goes on till the button is up, wherever that is */
const onMoveOut = (e: MouseEvent): void => {
  if (drag && !(e.target instanceof Node && view.value?.contains(e.target) === true)) {
    mouse(e, 'move', true);
  }
};
function onWheel(e: WheelEvent): void {
  if (!control.value || e.ctrlKey) {
    return;
  }
  e.preventDefault();
  const p = pointOf(boxOf(), e.clientX, e.clientY);
  if (p !== null) {
    send([{ type: 'mouse', kind: 'wheel', ...p, ...wheelOf(e), mods: modsOf(e) }]);
  }
}

// --- touches: a tap is a press, a long one the right button, a move turns the page, two fingers bring the picture nearer

const SLOP = 8;
const LONG = 550;
const zoom = ref({ scale: 1, x: 0, y: 0 });
type Finger = { x: number; y: number };
let tap: { at: Finger; last: Finger; moved: boolean; timer: ReturnType<typeof setTimeout> } | null = null;
let pinch: { gap: number; mid: Finger; from: { scale: number; x: number; y: number } } | null = null;
const finger = (one: Touch): Finger => ({ x: one.clientX, y: one.clientY });
function pressAt(f: Finger, right: boolean): void {
  const p = pointOf(boxOf(), f.x, f.y);
  if (p !== null) {
    const how = { ...p, button: right ? 'right' as const : 'left' as const, clicks: 1 };
    send([{ type: 'mouse', kind: 'move', ...p }, { type: 'mouse', kind: 'down', ...how }, { type: 'mouse', kind: 'up', ...how }]);
  }
}
function twoOf(e: TouchEvent): { gap: number; mid: Finger } {
  const [a, b] = [finger(e.touches[0]!), finger(e.touches[1]!)];
  return { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}
function dropTap(): void {
  if (tap !== null) {
    clearTimeout(tap.timer);
    tap = null;
  }
}
function onTouchStart(e: TouchEvent): void {
  if (state.value?.ask != null) {
    return;
  }
  if (e.touches.length === 2) {
    e.preventDefault();
    dropTap();
    pinch = { ...twoOf(e), from: { ...zoom.value } };
    return;
  }
  // a picture nobody controls yet lets the panel scroll under the finger
  if (e.touches.length !== 1) {
    return;
  }
  const f = finger(e.touches[0]!);
  dropTap();
  tap = { at: f, last: f, moved: false, timer: setTimeout(() => {
    tap = null;
    take(true);
    pressAt(f, true);
  }, LONG) };
}
function onTouchMove(e: TouchEvent): void {
  if (pinch !== null && e.touches.length === 2) {
    e.preventDefault();
    const now = twoOf(e);
    const box = view.value!.getBoundingClientRect();
    const scale = Math.min(4, Math.max(1, pinch.from.scale * now.gap / pinch.gap));
    // the point between the fingers stays between them
    const at0 = { x: (pinch.mid.x - box.left - pinch.from.x) / pinch.from.scale, y: (pinch.mid.y - box.top - pinch.from.y) / pinch.from.scale };
    zoom.value = {
      scale, x: Math.min(0, Math.max(box.width * (1 - scale), now.mid.x - box.left - at0.x * scale)), y: Math.min(0, Math.max(box.height * (1 - scale), now.mid.y - box.top - at0.y * scale)),
    };
    return;
  }
  if (tap === null) {
    if (control.value) {
      e.preventDefault();
    }
    return;
  }
  const f = finger(e.touches[0]!);
  if (!tap.moved && Math.hypot(f.x - tap.at.x, f.y - tap.at.y) < SLOP) {
    return;
  }
  clearTimeout(tap.timer);
  tap.moved = true;
  if (!control.value) {
    return;
  }
  e.preventDefault();
  const box = boxOf();
  const p = pointOf(box, tap.at.x, tap.at.y);
  const one = 1280 / Math.max(1, box.width);
  if (p !== null) {
    send([{ type: 'mouse', kind: 'wheel', ...p, dx: Math.round((tap.last.x - f.x) * one), dy: Math.round((tap.last.y - f.y) * one) }]);
  }
  tap.last = f;
}
function onTouchEnd(e: TouchEvent): void {
  pinch = e.touches.length === 2 ? pinch : null;
  if (tap === null) {
    return;
  }
  const { at: f, moved } = tap;
  dropTap();
  if (!moved) {
    // no presses of a mouse are made of this touch
    e.preventDefault();
    take(true);
    pressAt(f, false);
  }
}

// --- the keyboard

/** the field is never empty: a phone tells of «erase» only when there is something to erase */
const HOLD = '  ';
let typed = HOLD;
const down = new Map<string, BrowserEvent & { type: 'key' }>();
function release(): void {
  if (down.size > 0) {
    send([...down.values()].map(e => ({ ...e, kind: 'up' as const, mods: 0 })));
    down.clear();
  }
}
function rest(): void {
  typed = HOLD;
  if (keys.value !== null) {
    keys.value.value = HOLD;
    keys.value.setSelectionRange(HOLD.length, HOLD.length);
  }
}
function onKey(e: KeyboardEvent): void {
  e.stopPropagation();
  if (!control.value || e.isComposing || e.keyCode === 229) {
    return;
  }
  const deed = keyDeed({ type: e.type, key: e.key, code: e.code, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altGraph: e.getModifierState('AltGraph') });
  // pasting is an event of its own, which has the text
  if (deed === null || deed.is === 'paste') {
    return;
  }
  e.preventDefault();
  if (deed.is === 'send') {
    if (deed.event.type === 'key') {
      if (deed.event.kind === 'down') {
        down.set(deed.event.code, deed.event);
      } else {
        down.delete(deed.event.code);
      }
    }
    send([deed.event]);
  } else if (deed.is === 'leave') {
    take(false);
    view.value?.focus({ preventScroll: true });
  } else if (deed.is === 'copy' || deed.is === 'cut') {
    void copy(deed.is === 'cut');
  } else {
    void go(deed.is);
  }
}
function onInput(e: Event): void {
  const field = e.target as HTMLTextAreaElement;
  const composing = (e as InputEvent).isComposing;
  // an input method of a desk writes only what was chosen; a phone composes every word, and it is seen as it is typed
  if (composing && !touch) {
    return;
  }
  send(changeEvents(typed, field.value));
  typed = field.value;
  if (!composing) {
    rest();
  }
}
function onComposed(): void {
  if (keys.value !== null) {
    send(changeEvents(typed, keys.value.value));
    rest();
  }
}
function onPaste(e: ClipboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
  const text = e.clipboardData?.getData('text/plain') ?? '';
  if (control.value && text !== '') {
    send(textEvents(text.replace(/\r\n?/g, '\n')));
  }
}
function onBlur(): void {
  focused.value = false;
  release();
  rest();
}

// --- the clipboard, the addresses, the windows, the files

/** a text the browser of the person did not take by itself: a press of theirs copies it */
const kept = ref('');
async function copy(cut: boolean): Promise<void> {
  release();
  const got = await props.session.browserCopy(at, cut);
  if (!got.ok) {
    told.value = got;
  } else if (got.copied !== '') {
    kept.value = (await copyText(got.copied)) ? '' : got.copied;
    told.value = kept.value === '' ? { ok: true, text: t('browserTabs.copied') } : null;
    keys.value?.focus({ preventScroll: true });
  }
}
async function copyKept(): Promise<void> {
  if (await copyText(kept.value)) {
    kept.value = '';
    told.value = { ok: true, text: t('browserTabs.copied') };
  }
}

const address = ref('');
const editing = ref(false);
watch(() => state.value?.url ?? '', (url) => {
  if (!editing.value) {
    address.value = url;
  }
}, { immediate: true });
function go(op: 'back' | 'forward' | 'reload'): Promise<boolean> {
  release();
  return say(props.session.browserGo(at, op));
}
async function open(): Promise<void> {
  const url = addressOf(address.value);
  if (url !== '' && await say(props.session.browserGo(at, 'open', url))) {
    editing.value = false;
    take(true);
  }
}
const windowOf = (op: 'close' | 'switch', n: number): Promise<boolean> => say(props.session.browserWindow(at, op, n));

const answering = ref(false);
const sent = ref<number | null>(null);
let stop = new AbortController();
async function answer(given: BrowserAnswer): Promise<void> {
  const ask = state.value?.ask;
  if (ask == null || answering.value) {
    return;
  }
  answering.value = true;
  await say(props.session.browserAnswer(at, ask.id, given));
  answered(ask.id);
}
async function give(files: File[]): Promise<void> {
  const ask = state.value?.ask;
  if (ask == null || answering.value) {
    return;
  }
  answering.value = true;
  sent.value = 0;
  stop = new AbortController();
  const ok = await say(props.session.browserFiles(at, ask.id, files, (part) => { sent.value = part; }, stop.signal));
  sent.value = null;
  if (ok) {
    answered(ask.id);
  } else {
    answering.value = false;
  }
}
/** The question is put away at once: the next state brings the one after it, if any. */
function answered(id: string): void {
  answering.value = false;
  if (state.value?.ask?.id === id) {
    state.value = { ...state.value, ask: null };
  }
  void nextTick(() => keys.value?.focus({ preventScroll: true }));
}

const site = computed(() => /^https?:\/\/([^/?#]+)/.exec(state.value?.url ?? '')?.[1] ?? '');
const viewers = computed(() => state.value?.viewers ?? []);
const agentDoes = computed(() => {
  const op = state.value?.agent ?? null;
  return op === null ? '' : t('browserTabs.op.' + op) === 'browserTabs.op.' + op ? op : t('browserTabs.op.' + op);
});
const file = computed(() => state.value?.download ?? null);
const size = (n: number): string => (n < 1024 ? String(n) + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
function save(): void {
  if (file.value !== null) {
    props.download?.(chatOfTab(at), { name: file.value.name, size: file.value.size, mime: null, file: file.value.guid });
  }
}
// the whole page is seen at once: its height is that of the pane (of the window where no pane is) without the lines around it
const fits = computed(() => (filled.value ? 'calc((100vh - 7rem) * 1280 / 900)' : 'max(28rem, calc((100cqh - 11rem) * 1280 / 900))'));
const canFill = typeof document !== 'undefined' && document.fullscreenEnabled === true;
const filled = ref(false);
const onFill = (): void => { filled.value = document.fullscreenElement === root.value; };
const fill = (): void => void (filled.value ? document.exitFullscreen() : root.value?.requestFullscreen())?.catch(() => undefined);

// a phone shows its keyboard when a field of the page has the cursor, and hides it when none has
watch(() => state.value?.keyboard === true, (on) => {
  if (touch && control.value && state.value?.ask == null) {
    if (on) {
      keys.value?.focus({ preventScroll: true });
    } else {
      keys.value?.blur();
    }
  }
});

onMounted(() => {
  rest();
  watchTab();
  window.addEventListener('mouseup', onUp, true);
  window.addEventListener('mousemove', onMoveOut, true);
  document.addEventListener('fullscreenchange', onFill);
  const v = view.value!;
  v.addEventListener('wheel', onWheel, { passive: false });
  v.addEventListener('touchstart', onTouchStart, { passive: false });
  v.addEventListener('touchmove', onTouchMove, { passive: false });
  v.addEventListener('touchend', onTouchEnd, { passive: false });
  v.addEventListener('touchcancel', dropTap);
});
onUnmounted(() => {
  frames?.stop();
  release();
  sender.stop();
  dropTap();
  stop.abort();
  window.removeEventListener('mouseup', onUp, true);
  window.removeEventListener('mousemove', onMoveOut, true);
  document.removeEventListener('fullscreenchange', onFill);
});
</script>

<template>
  <div ref="root" class="flex min-w-0 flex-col gap-1.5" :class="filled ? 'h-full bg-default p-2' : ''" data-tab-live :data-tab-control="control || undefined">
    <ul v-if="(state?.windows.length ?? 0) > 1" class="flex min-w-0 gap-1 overflow-x-auto" :aria-label="t('browserTabs.windows')" data-tab-windows>
      <li v-for="w in state!.windows" :key="w.n" class="flex max-w-48 min-w-0 shrink-0 items-center rounded border text-xs" :class="w.current ? 'border-primary bg-elevated' : 'border-default'">
        <button type="button" class="min-w-0 cursor-pointer truncate px-2 py-1" :aria-current="w.current ? 'true' : undefined" :title="w.url" :data-tab-window="w.n" @click="w.current || void windowOf('switch', w.n)">{{ w.title || w.url || t('browserTabs.empty') }}</button>
        <button type="button" class="cursor-pointer px-1.5 py-1 text-dimmed hover:text-error" :title="t('browserTabs.closeWindow')" :aria-label="t('browserTabs.closeWindow')" :data-tab-window-close="w.n" @click="windowOf('close', w.n)">×</button>
      </li>
    </ul>
    <form class="flex min-w-0 items-center gap-0.5" @submit.prevent="open">
      <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-arrow-left" :title="t('browserTabs.go.back')" :aria-label="t('browserTabs.go.back')" data-tab-go="back" @click="go('back')" />
      <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-arrow-right" :title="t('browserTabs.go.forward')" :aria-label="t('browserTabs.go.forward')" data-tab-go="forward" @click="go('forward')" />
      <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-rotate-cw" :class="state?.loading ? 'animate-pulse' : ''" :title="t('browserTabs.go.reload')" :aria-label="t('browserTabs.go.reload')" data-tab-go="reload" @click="go('reload')" />
      <input
        v-model="address" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2048" :aria-label="t('browserTabs.address')"
        class="min-w-0 flex-1 rounded border border-default bg-elevated px-2 py-1 font-mono text-xs outline-none focus:border-primary" data-browser-address
        @focus="editing = true; ($event.target as HTMLInputElement).select()" @blur="editing = false; address = state?.url ?? ''" @keydown.stop
      >
      <UButton v-if="canFill" size="xs" variant="ghost" color="neutral" :icon="filled ? 'i-lucide-minimize' : 'i-lucide-maximize'" :title="t('browserTabs.fill')" :aria-label="t('browserTabs.fill')" data-tab-fill @click="fill" />
    </form>
    <div
      ref="view" tabindex="0" role="application" :aria-label="t('browserTabs.page') + (state?.title ? ': ' + state.title : '')" data-tab-view
      class="relative w-full overflow-hidden rounded border bg-elevated outline-none focus-visible:ring-2 focus-visible:ring-primary" :class="[control ? 'touch-none border-primary' : 'border-default', filled ? 'm-auto max-h-full' : 'mx-auto']"
      style="aspect-ratio: 1280 / 900" :style="{ cursor: control ? state?.cursor : 'pointer', maxWidth: fits }"
      @mousedown="onDown" @mousemove="onMove" @contextmenu.prevent.stop @keydown.enter.self.prevent="take(true)"
    >
      <div ref="sheet" class="absolute inset-0 origin-top-left" :style="{ transform: `translate(${String(zoom.x)}px, ${String(zoom.y)}px) scale(${String(zoom.scale)})` }">
        <img v-if="picture !== null" :src="picture" alt="" class="pointer-events-none size-full select-none" :class="trouble || state?.crashed ? 'opacity-50' : ''" draggable="false">
        <div v-else class="flex size-full items-center justify-center"><UIcon name="i-lucide-app-window" class="size-6 animate-pulse text-dimmed" /></div>
      </div>
      <textarea
        ref="keys" class="absolute start-0 top-0 size-px resize-none overflow-hidden opacity-0" style="font-size: 16px" tabindex="-1" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" :aria-label="t('browserTabs.keys')"
        data-tab-keys @keydown="onKey" @keyup="onKey" @input="onInput" @compositionend="onComposed" @paste="onPaste" @focus="focused = true" @blur="onBlur"
      />
      <div v-if="state?.ask" class="absolute inset-0 flex items-center justify-center bg-default/60 p-2" @mousedown.stop @touchstart.stop>
        <TabAsk :key="state.ask.id" :ask="state.ask" :site="site" :busy="answering" :sent="sent" @answer="answer" @files="give" @stop="stop.abort()" />
      </div>
      <p v-if="trouble || state?.crashed" class="absolute inset-x-0 bottom-0 bg-elevated/90 px-2 py-1 text-center text-xs text-muted" role="status" data-tab-trouble>{{ trouble || t('browserTabs.crashed') }}</p>
    </div>
    <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <UButton
        size="xs" :variant="control ? 'soft' : 'outline'" :color="control ? 'primary' : 'neutral'" :icon="control ? 'i-lucide-mouse-pointer-click' : 'i-lucide-mouse-pointer'"
        :label="t(control ? 'browserTabs.controlled' : 'browserTabs.control')" :title="t('browserTabs.controlHint')" :aria-pressed="control" data-tab-take @click="take(!control)"
      />
      <UButton v-if="touch && control" size="xs" variant="outline" color="neutral" icon="i-lucide-keyboard" :title="t('browserTabs.keyboard')" :aria-label="t('browserTabs.keyboard')" data-tab-keyboard @click="keys?.focus({ preventScroll: true })" />
      <UButton v-if="control" size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" :title="t('browserTabs.copy')" :aria-label="t('browserTabs.copy')" data-tab-copy @mousedown.prevent @click="copy(false)" />
      <span v-if="control && !focused && !touch" class="text-dimmed">{{ t('browserTabs.pressFirst') }}</span>
      <span v-if="agentDoes" class="flex items-center gap-1 text-primary" data-tab-agent><UIcon name="i-lucide-loader-circle" class="animate-spin" />{{ t('browserTabs.agent') }}: {{ agentDoes }}</span>
      <span v-if="viewers.length > 1" class="ms-auto flex min-w-0 items-center gap-1" data-tab-viewers><UIcon name="i-lucide-eye" class="shrink-0" /><span class="truncate">{{ viewers.map(v => v.who + (v.control ? ' ✎' : '')).join(', ') }}</span></span>
    </div>
    <p v-if="kept" class="flex items-center gap-2 text-xs"><span class="min-w-0 flex-1 truncate">{{ t('browserTabs.notCopied') }}</span><UButton size="xs" icon="i-lucide-copy" :label="t('browserTabs.copy')" data-tab-copy-kept @click="copyKept" /></p>
    <p v-if="told && told.text" class="text-xs" :class="told.ok ? 'text-success' : 'text-error'" role="status" data-tab-told>{{ told.text }}</p>
    <p v-if="file" class="flex min-w-0 items-center gap-2 text-xs" data-tab-file>
      <UIcon name="i-lucide-file-down" class="shrink-0" /><span class="min-w-0 truncate">{{ t(file.done ? 'browserTabs.downloaded' : 'browserTabs.downloading') }}: {{ file.name }}<template v-if="file.done"> · {{ size(file.size) }}</template></span>
      <UButton v-if="file.done && download != null" size="xs" variant="outline" color="neutral" class="ms-auto shrink-0" :label="t('browserTabs.save')" data-tab-save @click="save" />
    </p>
  </div>
</template>
