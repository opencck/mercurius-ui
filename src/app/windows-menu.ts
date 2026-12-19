// What the menu of a tab, a console or a chat of the list offers for windows: open it in a new window, or move it to
// another window of the member, named by its view and its open tab.
// spec: brief/client-app.md#окна-приложения (main repository)
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import type { AppWindowRecord } from '../protocol/windows.js';
import type { MenuItem } from './context-menu.js';
import type { AppWindow } from './windows.js';

/** A window as the person reads it: the main one, or its view and its open tab. */
export function windowLabel(w: AppWindowRecord, titleOf: (chat: string) => string): string {
  if (w.id === 'main') {
    return t('window.main');
  }
  const tab = w.active ?? w.chats.at(-1) ?? null;
  return t('window.' + w.view) + ': ' + (tab === null ? t('window.empty') : titleOf(tab));
}

/** The items for a chat of this window; none when the server keeps no windows. */
export function windowItems(win: AppWindow | null | undefined, chat: string, titleOf: (chat: string) => string, inWindow = true): MenuItem[] {
  if (win === null || win === undefined || !win.enabled.value) {
    return [];
  }
  return [
    { label: t('window.new'), icon: 'i-lucide-app-window', run: () => void win.give(chat, null) },
    ...(inWindow ? win.reachable.value.map(w => ({
      label: fill('window.moveTo', { name: windowLabel(w, titleOf) }),
      icon: 'i-lucide-square-arrow-out-up-right',
      run: () => void win.give(chat, w.id),
    })) : []),
  ];
}
