<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { computed } from 'vue';
import type { Session } from '../app/session.js';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { filePaneOf } from '../panes/panes.js';
import '../chat/words.js';
import { editsOf, unsavedOf } from './edits.js';
import { plainName } from './names.js';
import './words.js';

// The tab of a file with an unsaved text is being closed: save it, drop it, or stay.
// spec: brief/client-app.md#правка-файлов (main repository)
const props = defineProps<{ session: Session; /** the pane; null — nothing is asked */ pane: string | null }>();
const emit = defineEmits<{ close: []; stay: [] }>();
const file = computed(() => filePaneOf(props.pane));
const edit = computed(() => unsavedOf(props.session, props.pane));
/** another text lies there: which of the two stays is decided on the tab, where both can be seen */
const clash = computed(() => edit.value !== undefined && (edit.value.other !== null || edit.value.gone));

async function save(): Promise<void> {
  if (file.value !== null && (edit.value === undefined || await editsOf(props.session).save(file.value.source, file.value.path) !== null)) {
    emit('close');
  }
}
function drop(): void {
  if (file.value !== null) {
    editsOf(props.session).drop(file.value.source, file.value.path);
    emit('close');
  }
}
</script>

<template>
  <UModal :open="file !== null" :title="t('files.closeTitle')" :description="file === null ? '' : fill('files.closeAsk', { name: plainName(file.path) })" @update:open="(v: boolean) => { if (!v) emit('stay'); }">
    <template v-if="clash || edit?.error" #body>
      <p class="text-sm text-error" role="alert" data-close-error>{{ edit?.error || t('files.closeClash') }}</p>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="ghost" data-close-stay @click="emit('stay')">{{ t('cancel') }}</UButton>
        <UButton color="error" variant="soft" data-close-drop @click="drop">{{ t('files.discard') }}</UButton>
        <UButton :loading="edit?.saving === true" :disabled="clash" data-close-save @click="save">{{ t('save') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
