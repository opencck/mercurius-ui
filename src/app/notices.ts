// What is told to a person who looks away, the same in every carrier: an answer of the agent, a card or a question, the
// end of a long turn, and — when they ask for it — messages of other people. The carrier shows it (a notification of the
// system) and decides that the person is away. Only live messages count: a page of the history is not news.
// ref: references/hermes-agent/apps/desktop/src/store/native-notifications.ts@e96221fa:L24-L48 — a switch for each kind; the
//      buttons on a notification are not taken: a card is decided where its whole text is read
// spec: brief/client-app.md#уведомления-и-отметки (main repository)
import { watch, type Ref } from 'vue';
import { own, type AgentState } from '../state/index.js';
import type { Settings } from '../settings/index.js';

export type NoticeKind = 'answer' | 'card' | 'turn' | 'people';
export type Notice = { kind: NoticeKind; title: string; body: string; chat: string };
export type NoticeWords = { card: string; finished: string; file: string; agent: string };

/** The setting of the device that switches a kind. */
export const NOTICE_SETTINGS = { answer: 'noticeAnswer', card: 'noticeCard', turn: 'noticeTurn', people: 'noticePeople' } as const satisfies Record<NoticeKind, keyof Settings>;

/** a turn shorter than this ends without a notice: the person has hardly looked away */
export const LONG_TURN = 30_000;
const MAX_BODY = 200;

/** Follows the state of the agent; the result stops following. */
export function watchNotices(
  agent: Readonly<Ref<AgentState | null>>, notify: (n: Notice) => void, words: () => NoticeWords,
  options: { wants?: (kind: NoticeKind) => boolean; now?: () => number } = {},
): () => void {
  const now = options.now ?? Date.now;
  const tell = (n: Notice): void => {
    if (options.wants?.(n.kind) ?? true) {
      notify(n);
    }
  };
  /** the last message seen of each chat, and when the agent began to work there */
  const last = new Map<string, string>();
  const since = new Map<string, number>();
  /** a message of this turn came: its end is not told again */
  const spoke = new Set<string>();

  return watch(() => agent.value?.conversations, (conversations) => {
    const a = agent.value;
    if (a === null || conversations === undefined) {
      return;
    }
    const w = words();
    for (const [chat, c] of Object.entries(conversations)) {
      const title = own(a.chats, chat)?.title || w.agent;
      const m = c.messages.at(-1);
      if (m !== undefined && last.get(chat) !== m.id) {
        last.set(chat, m.id);
        if (m.at === null && !(m.author === 'person' && m.member === a.member?.id)) {
          const bot = m.author === 'bot';
          const kind = m.buttons.length > 0 ? 'card' : bot ? 'answer' : 'people';
          // a card is told by fixed words: its text names commands and arguments, and the notice is shown over a locked screen
          const body = kind === 'card' ? w.card : m.text.replace(/\s+/g, ' ').trim().slice(0, MAX_BODY) || w.file;
          tell({ kind, title: bot ? title : `${m.name} · ${title}`, body, chat });
          spoke.add(chat);
        }
      }
      const began = since.get(chat);
      if (c.status === 'working') {
        if (began === undefined) {
          since.set(chat, now());
          spoke.delete(chat);
        }
      } else if (c.status === 'idle' && began !== undefined) {
        since.delete(chat);
        if (!spoke.has(chat) && now() - began >= LONG_TURN) {
          tell({ kind: 'turn', title, body: w.finished, chat });
        }
      }
    }
  });
}

const unreadOf = (agent: AgentState | null, counts: (project: number | null) => boolean): number =>
  Math.min(99, Object.values(agent?.chats ?? {}).reduce((n, c) => n + (c.archived || !counts(c.project) ? 0 : c.unread), 0));

/** Unread messages of every chat not in the archive, up to 99: for the title of the page. */
export const unreadAll = (agent: AgentState | null): number => unreadOf(agent, () => true);

/** The same of the project chosen in the window, null — of the chats without a project: for the icon of the app. */
export const unreadOfProject = (agent: AgentState | null, project: number | null): number => unreadOf(agent, p => p === project);

/** The title of a page with the number of unread messages before it. */
export const titleWith = (unread: number, title: string): string => (unread > 0 ? `(${unread >= 99 ? '99+' : unread}) ${title}` : title);
