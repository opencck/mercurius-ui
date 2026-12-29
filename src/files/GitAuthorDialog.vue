<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Session } from '../app/session.js';
import { t } from '../i18n.js';
import type { GitAuthor } from '../protocol/index.js';
import '../chat/words.js';
import './words.js';

// Whose name stands in the commits of the member: one for all repositories of the workspace.
// spec: brief/client-app.md#автор-коммитов-участника (main repository)
const props = defineProps<{ session: Session }>();
const emit = defineEmits<{ saved: [author: GitAuthor]; close: [] }>();
const name = ref('');
const mail = ref('');
const error = ref('');
const busy = ref(true);
let gone = false;

function take(got: GitAuthor | { error: string }): GitAuthor | null {
  busy.value = false;
  error.value = 'error' in got ? got.error : '';
  return 'error' in got ? null : got;
}
onMounted(async () => {
  const got = take(await props.session.gitAuthor());
  if (got !== null && name.value === '' && mail.value === '') {
    [name.value, mail.value] = [got.name, got.mail];
  }
});
onBeforeUnmount(() => (gone = true));
async function save(): Promise<void> {
  if (busy.value) {
    return;
  }
  busy.value = true;
  const got = take(await props.session.gitAuthor({ name: name.value.trim(), mail: mail.value.trim() }));
  if (got !== null && !gone) {
    emit('saved', got);
  }
}
</script>

<template>
  <UModal open :title="t('git.author')" :description="t('git.authorNote')" @update:open="(v: boolean) => { if (!v) emit('close'); }">
    <template #body>
      <form class="space-y-2" @submit.prevent="save">
        <UInput v-model="name" class="w-full" maxlength="100" autofocus :placeholder="t('git.authorName')" :aria-label="t('git.authorName')" data-git-author-name />
        <UInput v-model="mail" class="w-full" maxlength="200" :placeholder="t('git.authorMail')" :aria-label="t('git.authorMail')" data-git-author-mail />
        <p v-if="error !== ''" class="text-sm text-error" role="alert" data-git-author-error>{{ error }}</p>
        <button type="submit" class="hidden" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="emit('close')">{{ t('cancel') }}</UButton>
        <UButton :loading="busy" data-git-author-save @click="save">{{ t('save') }}</UButton>
      </div>
    </template>
  </UModal>
</template>
