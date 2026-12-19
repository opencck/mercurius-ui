<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { nextTick, ref } from 'vue';

// A value shown as a line and changed in place: a press (or Enter on it) turns it into a field with «save» and
// «cancel»; Enter saves a line, Ctrl+Enter a text, Escape cancels. `busy` while the change goes; `error` is the
// server's answer under the field, kept open. A number field takes digits only and says its unit.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const props = withDefaults(defineProps<{
  name: string;
  value: string;
  kind?: 'line' | 'text' | 'number';
  placeholder?: string;
  /** what an empty value shows */
  empty?: string;
  /** the value as it is read, when it differs from what is edited (a number with its groups and its size) */
  shown?: string;
  unit?: string;
  max?: number;
  disabled?: boolean;
  busy?: boolean;
  error?: string;
  saveLabel: string;
  cancelLabel: string;
  editLabel: string;
}>(), { kind: 'line', placeholder: '', empty: '—', shown: '', unit: '', max: 2000, disabled: false, busy: false, error: '' });
const emit = defineEmits<{ save: [value: string] }>();

const editing = ref(false);
const draft = ref('');
const field = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);

function edit(): void {
  if (props.disabled) {
    return;
  }
  draft.value = props.value;
  editing.value = true;
  void nextTick(() => field.value?.focus());
}

function save(): void {
  const v = props.kind === 'text' ? draft.value.trim() : draft.value.trim().replace(/\s+/g, ' ');
  if (props.kind === 'number' && v !== '' && !/^\d+(\.\d+)?$/.test(v)) {
    return;
  }
  if (v === props.value) {
    editing.value = false;
    return;
  }
  emit('save', v);
}

function key(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    editing.value = false;
  } else if (e.key === 'Enter' && (props.kind !== 'text' || e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    save();
  }
}

/** the owner closes the field when the change went through */
defineExpose({ done: () => { editing.value = false; } });
</script>

<template>
  <div class="min-w-0" v-bind="{ ['data-' + name]: '' }">
    <button
      v-if="!editing" type="button" class="group flex w-full min-w-0 items-start gap-1.5 rounded px-1.5 py-1 text-start text-sm hover:bg-elevated/60 disabled:cursor-default disabled:hover:bg-transparent"
      :disabled="disabled" :aria-label="editLabel" :title="disabled ? '' : editLabel" v-bind="{ ['data-' + name + '-value']: '' }" @click="edit"
    >
      <span class="min-w-0 flex-1 whitespace-pre-wrap break-words" :class="value === '' ? 'text-dimmed' : ''">{{ value === '' ? empty : shown || value }}<span v-if="unit && value !== ''" class="text-dimmed"> {{ unit }}</span></span>
      <UIcon v-if="!disabled" name="i-lucide-pencil" class="mt-0.5 size-3.5 shrink-0 text-dimmed opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
    </button>
    <form v-else class="flex flex-col gap-1" @submit.prevent="save">
      <div class="flex items-start gap-1.5">
        <textarea
          v-if="kind === 'text'" ref="field" v-model="draft" rows="3" :maxlength="max" :placeholder="placeholder"
          class="min-w-0 flex-1 resize-y rounded border border-default bg-default px-2 py-1 text-sm" v-bind="{ ['data-' + name + '-field']: '' }" @keydown="key"
        />
        <input
          v-else ref="field" v-model="draft" :type="kind === 'number' ? 'text' : 'text'" :inputmode="kind === 'number' ? 'decimal' : 'text'" :maxlength="max" :placeholder="placeholder"
          class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" v-bind="{ ['data-' + name + '-field']: '' }" @keydown="key"
        >
        <span v-if="unit" class="self-center text-xs text-dimmed">{{ unit }}</span>
      </div>
      <div class="flex items-center gap-1">
        <UButton type="submit" size="xs" :loading="busy" icon="i-lucide-check" v-bind="{ ['data-' + name + '-save']: '' }">{{ saveLabel }}</UButton>
        <UButton size="xs" variant="ghost" color="neutral" :disabled="busy" @click="editing = false">{{ cancelLabel }}</UButton>
      </div>
    </form>
    <p v-if="error" class="mt-0.5 px-1.5 text-xs text-error" role="alert">{{ error }}</p>
  </div>
</template>
