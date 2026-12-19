<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue';
import { computed } from 'vue';

/** one action of the menu of a row; a dangerous one is red and the owner asks before it */
export type RowAction = { id: string; label: string; icon?: string; danger?: boolean };

// The secondary actions of a row behind «⋯»: the row keeps one main control (a switch, a button), the rest wait here.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const props = withDefaults(defineProps<{ actions: RowAction[]; label: string; disabled?: boolean }>(), { disabled: false });
const emit = defineEmits<{ act: [id: string] }>();
const items = computed(() => [props.actions.map(a => ({
  label: a.label, icon: a.icon, ...(a.danger === true ? { color: 'error' as const } : {}), onSelect: () => emit('act', a.id),
}))]);
</script>

<template>
  <UDropdownMenu v-if="actions.length > 0" :items="items" :content="{ align: 'end' }" :disabled="disabled">
    <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-ellipsis" :aria-label="label" :title="label" :disabled="disabled" data-row-menu />
  </UDropdownMenu>
</template>
