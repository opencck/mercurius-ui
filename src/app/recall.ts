// Messages of the member the agent has not got yet, taken back into the input: those sent while a turn goes on (the
// agent says which wait) and those in the queue of this device. The up arrow on the first line takes all of them as one
// text, Esc puts them back as they were while the turn goes on, Ctrl+X takes them back for good.
// spec: brief/client-app.md#отзыв-сообщения (main repository)
// ref: references/hermes-agent/ui-tui/src/app/useInputHandlers.ts@e96221fa:L573-L586 — the queue under the arrows; there
// one entry at a time and only of the client, here all at once and from the agent as well
import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue';
import { fill } from '../chat/words.js';
import { t } from '../i18n.js';
import { emptyConversation, own } from '../state/index.js';
import type { Attachments } from './attachments.js';
import type { Drafts } from './drafts.js';
import { ownMessage } from './feed.js';
import type { Attachment, SendOptions, Session } from './session.js';

type Item = { text: string; files: Attachment[]; replyTo: string | null; quote: string | null };
type Reply = { replyTo?: string; quote?: string };

export interface Recall {
  /** how many messages of the member wait */
  readonly count: ComputedRef<number>;
  /** what was taken back is in the input */
  readonly editing: ComputedRef<boolean>;
  /** a line to tell; '' — nothing */
  readonly notice: Ref<string>;
  /** what waits goes into the input */
  edit(): Promise<void>;
  /** what waits is taken back and gone */
  discard(): Promise<void>;
  /** Esc: what was taken back is sent again as it was; false — nothing was, or no turn goes on */
  restore(): Promise<boolean>;
  /** what the messages taken back answered: goes with the next send */
  reply(): Reply;
  /** the input was sent */
  done(): void;
  /** true — the key was for what waits */
  key(e: KeyboardEvent): boolean;
}

const replyOf = (i: { replyTo: string | null; quote: string | null } | undefined): Reply =>
  (i === undefined || i.replyTo === null ? {} : { replyTo: i.replyTo, ...(i.quote === null ? {} : { quote: i.quote }) });

export function useRecall(o: {
  session: Session; chat: () => string; text: Ref<string>; attachments: Attachments; drafts: Drafts;
  /** several people write in the chat */ group: () => boolean; enabled: () => boolean; /** a turn goes on */ working: () => boolean;
}): Recall {
  const { session, text, attachments } = o;
  const taken = ref<{ items: Item[]; before: string; files: Attachment[] } | null>(null);
  const notice = ref('');
  let busy = false;
  let gone = false;
  onScopeDispose(() => {
    gone = true;
  });
  const agent = session.agent;
  const waiting = computed(() => {
    const c = own(agent.value.conversations, o.chat()) ?? emptyConversation(o.chat());
    const me = agent.value.member?.id ?? null;
    const ids = new Set(c.waiting);
    return ids.size === 0 || !session.has('withdraw') ? [] : c.messages.filter(m => ids.has(m.id) && ownMessage(m, me, o.group())).map(m => m.id);
  });
  const queued = computed(() => (agent.value.connection === 'online' ? 0
    : Object.values(agent.value.pending).filter(p => p.chat === o.chat() && p.status === 'sending' && (p.files?.length ?? 0) === 0).length));
  const online = computed(() => agent.value.connection === 'online');
  const count = computed(() => (o.enabled() ? (online.value ? waiting.value.length : 0) + queued.value : 0));

  watch(o.chat, () => {
    taken.value = null;
    notice.value = '';
  }, { flush: 'sync' });
  watch(text, (v) => {
    notice.value = '';
    if (v === '' && attachments.files.value.length === 0) {
      // the person let it go: what comes next is another message
      taken.value = null;
    }
  }, { flush: 'sync' });

  /** Takes back all that waits; null — nothing could be. */
  async function take(chat: string): Promise<{ items: Item[]; lost: string[] } | null> {
    const ids = online.value ? waiting.value : [];
    const back = ids.length === 0 ? [] : await session.withdraw(chat, ids);
    if (back === null) {
      return null;
    }
    const items: Item[] = back.map(b => ({
      text: b.text, replyTo: b.replyTo, quote: b.quote,
      files: b.files.map(f => ({ name: f.name, size: f.size, type: f.mime ?? '', blob: new Blob([]), uploaded: f.file })),
    }));
    if (!online.value) {
      items.push(...session.unqueue(chat).map(q => ({ ...q, files: [] })));
    }
    return { items, lost: back.flatMap(b => b.lost) };
  }

  /** One taking at a time; `use` gets what came back. */
  async function once(use: (chat: string, got: { items: Item[]; lost: string[] }) => void): Promise<void> {
    if (busy || count.value === 0) {
      return;
    }
    busy = true;
    try {
      const chat = o.chat();
      const got = await take(chat);
      if (got === null) {
        return;
      }
      if (got.items.length === 0) {
        if (!gone && o.chat() === chat) {
          notice.value = t('waiting.delivered');
        }
        return;
      }
      use(chat, got);
    } finally {
      busy = false;
    }
  }
  const joined = (items: Item[], typed: string): string => [...items.map(i => i.text), typed].filter(s => s.trim() !== '').join('\n\n');

  return {
    count,
    editing: computed(() => taken.value !== null),
    notice,
    edit: () => once((chat, { items, lost }) => {
      if (gone || o.chat() !== chat) {
        // the person is in another chat already: the words wait for them in the draft
        o.drafts.set(chat, joined(items, o.drafts.get(chat)));
        return;
      }
      const before = text.value;
      const files = attachments.files.value;
      attachments.put(items.flatMap(i => i.files));
      text.value = joined(items, before);
      // taken back twice before the next send: Esc puts all of it back
      taken.value = { items: [...(taken.value?.items ?? []), ...items], before: taken.value?.before ?? before, files: taken.value?.files ?? files };
      notice.value = lost.length === 0 ? '' : fill('waiting.lost', { names: lost.join(', ') });
    }),
    discard: () => once(() => undefined),
    async restore() {
      const was = taken.value;
      if (was === null) {
        return false;
      }
      taken.value = null;
      if (!o.working()) {
        // no turn to join: sending would start one, which the person did not ask for
        return false;
      }
      const chat = o.chat();
      attachments.clear();
      attachments.put(was.files);
      text.value = was.before;
      for (const i of was.items) {
        if (i.text.trim() !== '' || i.files.length > 0) {
          const options: SendOptions = { ...(i.files.length === 0 ? {} : { files: i.files }), ...replyOf(i) };
          await session.send(chat, i.text, options);
        }
      }
      return true;
    },
    reply: () => replyOf(taken.value?.items.find(i => i.replyTo !== null)),
    done() {
      taken.value = null;
      notice.value = '';
    },
    key(e) {
      if (e.shiftKey || e.altKey || e.metaKey || busy) {
        return false;
      }
      const area = e.target as HTMLTextAreaElement;
      if (e.key === 'Escape' && taken.value !== null && o.working()) {
        void this.restore();
        return true;
      }
      if (count.value === 0) {
        return false;
      }
      if (e.key === 'ArrowUp' && !e.ctrlKey && !area.value.slice(0, area.selectionStart).includes('\n')) {
        void this.edit();
        return true;
      }
      if (e.code === 'KeyX' && e.ctrlKey && area.selectionStart === area.selectionEnd) {
        void this.discard();
        return true;
      }
      return false;
    },
  };
}
