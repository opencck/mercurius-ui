<script setup lang="ts">
import { onMounted, ref } from 'vue';

// A title edited where it is shown — a chat in the list, a console on its tab: Enter or leaving the field keeps a new
// title, Esc keeps the old one, an empty or unchanged title is no change. A press inside does not reach the row or the
// tab under it, so a tab is not dragged and a chat is not opened while its title is edited.
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository) — переименование на месте
const props = defineProps<{ value: string; max: number }>();
const emit = defineEmits<{ save: [title: string]; cancel: [] }>();

const text = ref(props.value);
const input = ref<HTMLInputElement | null>(null);
let done = false;

onMounted(() => {
  input.value?.focus();
  input.value?.select();
});

function finish(keep: boolean): void {
  if (done) {
    return;
  }
  done = true;
  const title = text.value.trim();
  if (keep && title !== '' && title !== props.value) {
    emit('save', title);
  } else {
    emit('cancel');
  }
}

function onKey(e: KeyboardEvent): void {
  e.stopPropagation();
  if (e.isComposing) {
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    finish(true);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    finish(false);
  }
}
</script>

<template>
  <input
    ref="input"
    v-model="text"
    type="text"
    :maxlength="max"
    class="min-w-0 flex-1 rounded border border-primary/60 bg-default px-1 py-0 text-sm text-default outline-none"
    data-inline-title
    @keydown="onKey"
    @blur="finish(true)"
    @mousedown.stop
    @pointerdown.stop
    @click.stop
    @dblclick.stop
  />
</template>
