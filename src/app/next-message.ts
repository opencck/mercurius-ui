import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import type { Session } from './session.js';

/**
 * The likely next message of the member, grey in an empty input after an answer: Tab or the right arrow puts it into
 * the input, a text there hides it, and it is back once the input is empty again. A message sent, a new turn and
 * another chat drop it. In a chat of several people the server gives it only to the one the answer was for. It is asked for only when it can be seen, and is never sent by itself.
 *
 * spec: brief/client-app.md#подсказка-следующего-сообщения (main repository)
 */
export function useNextMessage(o: { session: Session; chat: () => string; text: Ref<string>; status: () => string; enabled: () => boolean; /** the model chosen for it; null — the one of the chat */ model: () => string | null }) {
  const got = ref('');
  /** what was asked for before a message was sent, a new turn or another chat is late */
  let asked = 0;
  /** an answer came while the window was out of sight: asked for when the person is back */
  let away = false;
  const drop = (): void => {
    asked++;
    away = false;
    got.value = '';
  };
  const wanted = (): boolean => o.enabled() && o.session.has('suggest') && o.session.agent.value.connection === 'online'
    && o.text.value === '';
  watch(o.chat, drop, { flush: 'sync' });
  watch([o.chat, o.status], async ([chat, now], [chatBefore, before]) => {
    if (now === 'working') {
      drop();
    }
    // only an answer that came here: a chat opened later asks for nothing
    if (chat !== chatBefore || before !== 'working' || now !== 'idle' || !wanted()) {
      return;
    }
    if (document.visibilityState === 'visible') {
      await ask();
    } else {
      away = true;
    }
  });
  async function ask(): Promise<void> {
    away = false;
    const mine = ++asked;
    const text = await o.session.suggest(o.chat(), o.model());
    if (mine === asked && text !== null) {
      got.value = text;
    }
  }
  const back = (): void => {
    if (away && document.visibilityState === 'visible' && wanted()) {
      void ask();
    }
  };
  document.addEventListener('visibilitychange', back);
  onScopeDispose(() => document.removeEventListener('visibilitychange', back));
  const suggestion = computed(() => (o.text.value === '' && o.enabled() ? got.value : ''));
  /** Tab or the right arrow takes it; true — the key was the suggestion's. */
  function key(e: KeyboardEvent): boolean {
    if (suggestion.value === '' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || (e.key !== 'Tab' && e.key !== 'ArrowRight')) {
      return false;
    }
    o.text.value = suggestion.value;
    return true;
  }
  return { suggestion, key, /** a message was sent: the suggestion answered the one before it */ drop };
}
