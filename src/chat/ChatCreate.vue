<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UFormField from '@nuxt/ui/components/FormField.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import URadioGroup from '@nuxt/ui/components/RadioGroup.vue';
import USelect from '@nuxt/ui/components/Select.vue';
import { computed, ref, watch } from 'vue';
import type { Project } from '../protocol/index.js';
import { t } from '../i18n.js';
import './words.js';

// A new chat: personal (with or without a project) or shared (only in a project the member may write to).
// spec: brief/client-app.md#чаты-клиентского-приложения (main repository)
const props = defineProps<{ open: boolean; projects: Project[]; project: number | null; busy?: boolean }>();
const emit = defineEmits<{ create: [kind: 'private' | 'shared', title: string, project: number | null]; cancel: [] }>();

const MAX_TITLE = 120;
const kind = ref<'private' | 'shared'>('private');
const title = ref('');
const chosen = ref<number | 'none'>('none');

watch(() => props.open, (open) => {
  if (open) {
    kind.value = 'private';
    title.value = '';
    chosen.value = props.project ?? 'none';
  }
});

const writable = computed(() => props.projects.filter(p => p.access !== 'read'));
const options = computed(() => [
  ...(kind.value === 'shared' ? [] : [{ label: t('noProject'), value: 'none' as const }]),
  ...(kind.value === 'shared' ? writable.value : props.projects).map(p => ({ label: p.name, value: p.id })),
]);
const valid = computed(() => title.value.trim() !== '' && [...title.value.trim()].length <= MAX_TITLE && (kind.value === 'private' || chosen.value !== 'none'));

watch(kind, (k) => {
  if (k === 'shared' && !writable.value.some(p => p.id === chosen.value)) {
    chosen.value = writable.value[0]?.id ?? 'none';
  }
});

function submit(): void {
  if (valid.value && props.busy !== true) {
    emit('create', kind.value, title.value.trim(), chosen.value === 'none' ? null : chosen.value);
  }
}
</script>

<template>
  <UModal :open="open" :title="t('newChat')" @update:open="(v: boolean) => { if (!v) emit('cancel'); }">
    <template #body>
      <form class="space-y-4" data-chat-create @submit.prevent="submit">
        <URadioGroup
          v-model="kind"
          orientation="horizontal"
          :items="[{ label: t('kind.private'), value: 'private' }, { label: t('kind.shared'), value: 'shared' }]"
        />
        <UFormField :label="t('title')">
          <UInput v-model="title" :maxlength="MAX_TITLE" class="w-full" autofocus data-chat-title />
        </UFormField>
        <UFormField :label="t('project')" v-bind="kind === 'shared' ? { help: t('sharedNeedsProject') } : {}">
          <USelect v-model="chosen" :items="options" :placeholder="t('chooseProject')" class="w-full" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="emit('cancel')">{{ t('cancel') }}</UButton>
        <UButton :disabled="!valid" :loading="busy" data-chat-create-ok @click="submit">{{ t('create') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
