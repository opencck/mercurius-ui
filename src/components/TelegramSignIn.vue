<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import UButton from '@nuxt/ui/components/Button.vue';
import { t } from '../i18n.js';
import { fill } from '../chat/words.js';
import type { BotLogin } from '../app/login.js';
import QrCode from './QrCode.vue';
import './login-words.js';

// The ways to sign in through Telegram on the sign-in screen: Telegram OpenID Connect (the browser goes to Telegram
// and back) and the link to the bot with its QR and the number to pick there. Only the ways the agent offers are
// given; the carrier makes them (it holds the key of the device).
// spec: brief/client-app.md#экран-входа (main repository)
const props = defineProps<{
  /** the sign-in through the bot; null — the agent does not offer it here */
  bot: BotLogin | null;
  /** goes to Telegram; an error key when it could not start; null — not offered */
  oidc: (() => Promise<string | null>) | null;
  /** the carrier's way out to the bot (a new tab, the system browser): the link is the agent's own t.me link */
  openLink: (url: string) => void;
}>();

const leaving = ref(false);
const oidcError = ref('');

async function telegram(): Promise<void> {
  leaving.value = true;
  oidcError.value = '';
  let failed: string | null = 'unknown';
  try {
    failed = await props.oidc!();
  } catch {
    failed = 'bad_key';
  } finally {
    // the browser leaves for Telegram on success; otherwise the button works again
    if (failed !== null) {
      leaving.value = false;
      oidcError.value = t('error.' + failed);
    }
  }
}

onUnmounted(() => props.bot?.cancel());
</script>

<template>
  <div v-if="bot !== null || oidc !== null" class="flex flex-col gap-3">
    <div class="flex items-center gap-2 text-xs text-muted">
      <span class="h-px flex-1 bg-(--ui-border)" /><span>{{ t('login.or') }}</span><span class="h-px flex-1 bg-(--ui-border)" />
    </div>
    <UButton v-if="oidc !== null" color="neutral" variant="outline" icon="i-lucide-send" block :loading="leaving" @click="telegram">
      {{ t('login.telegram') }}
    </UButton>
    <p v-if="oidcError !== ''" class="text-sm text-error" role="alert">{{ oidcError }}</p>
    <template v-if="bot !== null">
      <UButton v-if="bot.phase.value === 'idle'" color="neutral" variant="outline" icon="i-lucide-qr-code" block @click="bot.begin()">
        {{ t('login.bot') }}
      </UButton>
      <p v-else-if="bot.phase.value === 'starting'" class="text-sm text-muted">{{ t('login.starting') }}</p>
      <div v-else-if="bot.phase.value === 'waiting' && bot.start.value !== null" class="flex flex-col items-center gap-3 text-center" data-test="bot-login">
        <p class="text-sm">{{ fill('login.pick', { n: bot.start.value.digits }) }}</p>
        <p class="font-mono text-3xl font-semibold tracking-widest" data-test="digits">{{ bot.start.value.digits }}</p>
        <UButton icon="i-lucide-external-link" @click="openLink(bot.start.value.link)">{{ t('login.openBot') }}</UButton>
        <QrCode :text="bot.start.value.link" :label="t('login.qr')" />
        <p class="text-xs text-muted">{{ t('login.scan') }}</p>
        <p class="text-xs text-muted">{{ t('login.forwarded') }}</p>
        <p class="text-sm text-muted">{{ t('login.waiting') }}</p>
        <UButton color="neutral" variant="ghost" size="sm" @click="bot.cancel()">{{ t('login.cancel') }}</UButton>
      </div>
      <div v-else-if="bot.phase.value !== 'ready'" class="flex flex-col gap-2">
        <p class="text-sm text-error" role="alert">
          {{ bot.phase.value === 'failed' ? t('error.' + bot.error.value) : t('login.' + bot.phase.value) }}
        </p>
        <UButton color="neutral" variant="outline" block @click="bot.begin()">{{ t('login.again') }}</UButton>
      </div>
    </template>
  </div>
</template>
