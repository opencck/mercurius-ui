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
