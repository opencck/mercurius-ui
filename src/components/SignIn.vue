<script setup lang="ts">
import { ref } from 'vue';
import UButton from '@nuxt/ui/components/Button.vue';
import UCard from '@nuxt/ui/components/Card.vue';
import UFormField from '@nuxt/ui/components/FormField.vue';
import UInput from '@nuxt/ui/components/Input.vue';
import { t } from '../i18n.js';

// The sign-in form: an address and a sign-in code (an mdc1. line or a code from the chat). What the code is and
// where it goes is the application's business — it gets them through `signIn` and answers with an error key or null.
// The placeholder is the word signInPlaceholder, so a carrier changes it with addWords.
const props = withDefaults(defineProps<{
  server?: string;
  /** a message to show above the form, e.g. why the previous session ended */
  notice?: string;
  /** the hint under the title; the shared one by default */
  hint?: string;
  /** false — the address comes with the code only (the web app is on the agent's own address) */
  withAddress?: boolean;
  signIn: (server: string, secret: string) => Promise<string | null>;
}>(), { server: '', notice: '', hint: '', withAddress: true });

const address = ref(props.server);
const secret = ref('');
const error = ref(props.notice);
const busy = ref(false);

async function submit(): Promise<void> {
  busy.value = true;
  error.value = '';
  try {
    const failed = await props.signIn(address.value, secret.value);
    if (failed === null) {
      secret.value = '';
    } else {
      error.value = t('error.' + failed);
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-6">
    <UCard class="w-full max-w-md">
      <template #header>
        <h1 class="text-lg font-semibold">{{ t('signInTitle') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ hint === '' ? t('signInHint') : hint }}</p>
      </template>
      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <UFormField v-if="withAddress" :label="t('server')">
          <UInput v-model="address" placeholder="https://agent.example" autocomplete="url" class="w-full" />
        </UFormField>
        <UFormField :label="t('key')">
          <UInput v-model="secret" type="password" :placeholder="t('signInPlaceholder')" autocomplete="off" class="w-full" />
        </UFormField>
        <p v-if="error !== ''" class="text-sm text-error" role="alert">{{ error }}</p>
        <UButton type="submit" :loading="busy" block>{{ t('connect') }}</UButton>
      </form>
      <!-- other ways to sign in the carrier offers (through Telegram) -->
      <div v-if="$slots.default" class="mt-4"><slot /></div>
    </UCard>
  </div>
</template>
