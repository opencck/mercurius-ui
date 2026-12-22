import { ref, watch } from 'vue';
import type { ChatSettings } from '../protocol/index.js';
import type { Session } from './session.js';

/**
 * What the settings.json files say for a chat, read when the chat opens and when a turn begins: a file changed since is
 * seen by the next turn. Null — an older server, or nothing told yet.
 *
 * spec: brief/client-app.md#файл-настроек (main repository)
 */
export function useChatSettings(session: Session, chat: () => string, status: () => string) {
  const settings = ref<ChatSettings | null>(null);
  async function load(): Promise<void> {
    const at = chat();
    const got = session.has('settings') && session.agent.value.connection === 'online' ? await session.chatSettings(at) : null;
    if (at === chat() && got !== null) {
      settings.value = got;
    }
  }
  watch(() => `${chat()}\n${session.agent.value.connection === 'online' ? 1 : 0}`, (now, before) => {
    if (before !== undefined && now.split('\n')[0] !== before.split('\n')[0]) {
      settings.value = null;
    }
    void load();
  }, { immediate: true });
  watch(status, (now) => {
    if (now === 'working') {
      void load();
    }
  });
  return settings;
}
