// What a member may do with a chat besides reading and writing, in one place for every menu of it: the list and the
// head of the chat view, the tab of a console. The server tells who manages a chat and who may share it; a server that
// does not tell is asked and refuses, as before.
// spec: brief/client-app.md#личный-чат-становится-общим (main repository)
import type { ChatItem } from '../protocol/index.js';
import type { Session } from './session.js';

/** what asks first: to make a private chat shared, to leave a shared one, to delete */
export type Deed = 'share' | 'leave' | 'delete';

export const DEED_ICONS: Record<Deed, string> = { share: 'i-lucide-users', leave: 'i-lucide-log-out', delete: 'i-lucide-trash-2' };

/** Renames, archives and deletes the chat; a place of a messenger is managed in its messenger. */
export const mayManage = (chat: ChatItem): boolean => chat.kind !== 'place' && (chat.canManage ?? true);
/** Who sets whether the agent answers only when mentioned: who manages a shared chat; for a place the server says. */
export const mayMode = (chat: ChatItem): boolean => (chat.kind === 'place' ? chat.canMode === true : chat.kind === 'shared' && mayManage(chat));
/** The words of that switch: in a messenger the mode is of the whole group, whatever topic it is switched from. */
/**
 * Whether the buttons of cards work in a chat: only where the member reads alone — their main private chat, and a
 * private chat of the app when the server takes a press there.
 *
 * spec: brief/agent-loop.md#место-карточки (main repository)
 */
export const mayPress = (session: Pick<Session, 'has'>, chat: ChatItem | null, main: boolean): boolean => main || (chat?.kind === 'private' && chat.canWrite && session.has('press'));
export const modeWord = (chat: ChatItem): string => (chat.kind === 'place' ? 'action.mentionOnlyGroup' : 'action.mentionOnly');

export function deedsOf(session: Session, chat: ChatItem): Deed[] {
  return [
    ...(chat.kind === 'private' && chat.canShare === true && session.has('share') ? ['share' as const] : []),
    // who reads the chat by the project alone is not in it: there is nothing to leave
    ...(chat.kind === 'shared' && chat.canWrite ? ['leave' as const] : []),
    ...(mayManage(chat) ? ['delete' as const] : []),
  ];
}

export const runDeed = (session: Session, chat: string, deed: Deed): Promise<boolean> =>
  (deed === 'share' ? session.shareChat(chat) : deed === 'leave' ? session.leaveChat(chat) : session.deleteChat(chat));

/** One item of a menu of a chat: what it says, its icon, whether it is checked, what it does. */
export type ChatSetting = { label: string; icon: string; checked?: boolean; run: () => void };

/**
 * What a member sets on a chat, the same in every menu of it (the list of the chat view, the tab of a console): pin,
 * the members, answering only when mentioned and the mirror of the project of a shared chat — as the member may.
 *
 * spec: brief/client-app.md#вид-консоль (main repository) — меню вкладки как меню чата
 */
export function chatSettings(session: Session, chat: ChatItem, words: (key: string) => string, members: () => void): ChatSetting[] {
  const shared = chat.kind === 'shared';
  const manages = mayManage(chat);
  return [
    ...(session.has('marks') ? [{ label: words(chat.pinned ? 'action.unpin' : 'action.pin'), icon: chat.pinned ? 'i-lucide-pin-off' : 'i-lucide-pin', run: () => void session.pinChat(chat.id, !chat.pinned) }] : []),
    ...(shared ? [{ label: words('action.members'), icon: 'i-lucide-users', run: members }] : []),
    ...(mayMode(chat) ? [{ label: words(modeWord(chat)), icon: 'i-lucide-at-sign', checked: chat.mentionOnly, run: () => void session.setMentionOnly(chat.id, !chat.mentionOnly) }] : []),
    ...(shared && manages && chat.project !== null && session.has('mirror') && chat.mirror !== undefined
      ? [{ label: words('action.mirror'), icon: 'i-lucide-repeat', checked: chat.mirror, run: () => void session.setMirror(chat.id, chat.mirror !== true) }] : []),
  ];
}
