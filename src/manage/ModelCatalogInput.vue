<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UIcon from '@nuxt/ui/components/Icon.vue';
import { onUnmounted, ref, watch } from 'vue';
import { t } from '../i18n.js';
import './words.js';

// The input of a model of the section of models: what is typed narrows the models of the connected providers that fit
// the category (asked of the server a moment after typing stops); a click on one takes it, Enter takes what is typed —
// a name of the owner's own address, of an MCP or of a peer is typed as it is.
// spec: brief/models.md#списки-категорий-в-клиентском-приложении (main repository)
const props = defineProps<{
  category: string;
  catalog?: ((category: string, query: string) => Promise<{ id: string; detail: string }[]>) | undefined;
  label: string;
  placeholder: string;
  disabled: boolean;
}>();
const value = defineModel<string>({ required: true });
const emit = defineEmits<{ submit: [] }>();

/** how long after the last key the catalog is asked */
const WAIT_MS = 250;
const items = ref<{ id: string; detail: string }[]>([]);
let timer: ReturnType<typeof setTimeout> | null = null;
let asked = 0;

async function load(query: string): Promise<void> {
  if (props.catalog === undefined || props.category === '') {
    return;
  }
  const n = ++asked;
  const got = await props.catalog(props.category, query);
  if (n === asked) {
    items.value = got.slice(0, 12);
  }
}
watch(value, (now) => {
  if (timer !== null) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => void load(now.trim()), WAIT_MS);
}, { immediate: true });
onUnmounted(() => {
  if (timer !== null) {
    clearTimeout(timer);
  }
});

function take(id: string): void {
  value.value = id;
  emit('submit');
}
</script>

<template>
  <form class="flex flex-col gap-1" data-manage-input data-manage-model @submit.prevent="emit('submit')">
    <div class="flex gap-2">
      <input
        v-model="value" type="text" autocomplete="off" spellcheck="false" :aria-label="label" :placeholder="placeholder || label"
        class="min-w-0 flex-1 rounded border border-default bg-default px-2 py-1 text-sm" data-manage-model-search
      >
      <UButton type="submit" size="xs" :disabled="disabled || value.trim() === ''">{{ t('manage.run') }}</UButton>
    </div>
    <ul v-if="items.length > 0" class="max-h-56 overflow-y-auto rounded border border-default text-xs" role="listbox" :aria-label="label">
      <li v-for="m in items" :key="m.id">
        <button
          type="button" role="option" :aria-selected="value === m.id" :disabled="disabled"
          class="flex w-full min-w-0 items-center gap-1.5 px-2 py-1 text-left hover:bg-elevated" :data-manage-model-item="m.id" @click="take(m.id)"
        >
          <UIcon name="i-lucide-plus" class="shrink-0 text-dimmed" /><span class="min-w-0 flex-1 truncate">{{ m.id }}</span>
          <span v-if="m.detail !== ''" class="shrink-0 text-dimmed">{{ m.detail }}</span>
        </button>
      </li>
    </ul>
  </form>
</template>
