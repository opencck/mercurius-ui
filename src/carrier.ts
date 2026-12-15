// What the app asks of its carrier (the web page, the Mini App, the desktop window): the capabilities it has now and
// a way to open an address outside the app. The code asks a capability, never which carrier it runs in. The
// transport and the key store of the device are the carrier's too; they come through the protocol (socket, identity).
// spec: brief/client-app.md#носители-и-возможности (main repository)
import { inject, ref, type InjectionKey, type Ref } from 'vue';

export type Capability = 'telegramInitData' | 'telegramOidc' | 'install' | 'systemNotifications' | 'tray' | 'autostart'
  | 'globalShortcut' | 'saveDialog' | 'encryptedStore' | 'multiAgent' | 'machineAccess';

export type Capabilities = Readonly<Record<Capability, boolean>>;

export const NO_CAPABILITIES: Capabilities = Object.freeze({
  telegramInitData: false, telegramOidc: false, install: false, systemNotifications: false, tray: false, autostart: false,
  globalShortcut: false, saveDialog: false, encryptedStore: false, multiAgent: false, machineAccess: false,
});

/** What the carrier can do now; a carrier may learn part of it later (the web — from the agent after start). */
export const CAPABILITIES: InjectionKey<Readonly<Ref<Capabilities>>> = Symbol('mercurius.capabilities');

/** The capabilities the carrier provided; none of them when it provided nothing. */
export function useCapabilities(): Readonly<Ref<Capabilities>> {
  return inject(CAPABILITIES, () => ref(NO_CAPABILITIES), true);
}

/**
 * The edit commands of a carrier that has them (the desktop): the menu of the right button asks its main process to copy,
 * paste or put a word of the spelling, and hears the misspelled word under the pointer. A carrier without them (the web)
 * leaves the fields to the menu of the browser.
 * spec: brief/client-app.md#вид-чат (main repository) — меню правой кнопки
 */
export type CarrierEdit = {
  edit(command: 'copy' | 'cut' | 'paste' | 'selectAll'): void;
  replaceMisspelling(word: string): void;
  copyImage(): void;
  onSpelling(fn: (s: { word: string; suggestions: string[] }) => void): () => void;
};

export const CARRIER_EDIT: InjectionKey<CarrierEdit> = Symbol('mercurius.carrierEdit');

/** The edit commands of the carrier; null — it has none. */
export function useCarrierEdit(): CarrierEdit | null {
  return inject(CARRIER_EDIT, null);
}

/** The address as the browser reads it, when it is http(s) with a host; anything else (javascript:, file:, data:, a relative path) is null. */
export function externalUrl(raw: string): string | null {
  if (!/^https?:\/\//i.test(raw)) {
    return null;
  }
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname !== '' ? u.href : null;
  } catch {
    return null;
  }
}

export type LinkRequest = { url: string; host: string };

export type LinkConfirmState = {
  /** the address waiting for the person's answer; null — nothing asked */
  readonly request: Ref<LinkRequest | null>;
  ask(url: string): void;
  confirm(): void;
  cancel(): void;
};

/**
 * Leaving the app for an address of an answer: the person sees the host and the whole address and agrees first,
 * because the text of a link is the model's and may name another site. `open` is the carrier's way out (a new tab,
 * the system browser); it gets only an http(s) address the person agreed to.
 * spec: brief/client-app.md#рендер-ответа-и-быстродействие (main repository) — переход по ссылке ответа
 */
export function useLinkConfirm(open: (url: string) => void): LinkConfirmState {
  const request = ref<LinkRequest | null>(null);
  return {
    request,
    ask(url) {
      const safe = externalUrl(url);
      request.value = safe === null ? null : { url: safe, host: new URL(safe).host };
    },
    confirm() {
      const asked = request.value;
      request.value = null;
      if (asked !== null) {
        open(asked.url);
      }
    },
    cancel() {
      request.value = null;
    },
  };
}
