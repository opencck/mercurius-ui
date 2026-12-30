// The menu of the right button: what it landed on, resolved from the page in one place, and what it offers there. An
// element with a menu of its own (a chat in the list, a message, the tab of a console) registers it; the menu then adds
// what fits the place — the edit commands of a field, the link, the selected text. A field keeps the menu of the
// browser where the carrier has no edit commands (the web page): there paste and the spelling work, here they could
// not. Text from the agent stays text: a link opens only through the confirmation of the app.
// spec: brief/client-app.md#вид-чат (main repository) — меню правой кнопки
// ref: references/hermes-agent/apps/desktop/src/app/context-menu/target.ts@e96221fa:L31-L64 (resolveDomTarget) — одна функция «элемент → цель», поле ввода главнее ссылки вокруг, выделение снимается в момент щелчка
// ref: references/hermes-agent/apps/desktop/src/app/context-menu/app-context-menu.tsx@e96221fa:L98-L124, L742-L762 — поле в вебе — меню браузера; выделение засчитывается месту, только если пересекает его
import { onUnmounted, watch, type Ref } from 'vue';
import type { CarrierEdit } from '../carrier.js';
import { t } from '../i18n.js';
import '../chat/words.js';


export type MenuItem = { label: string; icon?: string; danger?: boolean; disabled?: boolean; /** the one of several that is chosen now */ checked?: boolean; run: () => void };
export type MenuSections = MenuItem[][];

export type MenuEnv = {
  edit: Omit<CarrierEdit, 'onSpelling'> | null;
  /** leaves the app for an address after the person agrees (useLinkConfirm); null — the link is only copied */
  openLink: ((url: string) => void) | null;
  copyText: (text: string) => void;
};

export type MenuTarget = {
  /** the element under the pointer */
  at: Element | null;
  editable: HTMLElement | null;
  link: string | null;
  image: boolean;
  /** the selected text at the moment of the click */
  selection: string;
  /** the click landed on the selected text, not beside it */
  selectedHere: boolean;
  /** the message under the pointer; `selected` — the whole selection is inside it */
  message: { chat: string; id: string; text: string; selected: boolean } | null;
};

export type Spelling = { word: string; suggestions: string[] };

const own = new WeakMap<Element, (target: MenuTarget) => MenuSections>();

/** An element offers a menu of its own; the nearest one up from the click is asked. */
export function provideMenu(el: Element, menu: (target: MenuTarget) => MenuSections): () => void {
  own.set(el, menu);
  return () => {
    own.delete(el);
  };
}

/** A component offers the menu of its root element while it is on the page. */
export function useMenu(el: Ref<Element | null>, menu: (target: MenuTarget) => MenuSections): void {
  let stop: (() => void) | null = null;
  watch(el, (now) => {
    stop?.();
    stop = now === null ? null : provideMenu(now, menu);
  }, { immediate: true, flush: 'sync' });
  onUnmounted(() => stop?.());
}

function editableOf(el: Element | null): HTMLElement | null {
  // the hidden field of the text editor only takes the keyboard: the text has a menu of its own (files/CodeView.vue)
  if (el?.hasAttribute('data-me-field') === true) {
    return null;
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.disabled || el.readOnly ? null : el;
  }
  const host = el?.closest('[contenteditable]');
  return host instanceof HTMLElement && host.isContentEditable ? host : null;
}

/** What the right button landed on, read at the moment of the click. */
export function targetOf(el: Element | null, selection: Selection | null): MenuTarget {
  // a link of a message carries its address apart from href (src/render/vnodes.ts): only the app opens it
  const anchor = el?.closest('a[href], a[data-href]');
  const href = (anchor?.getAttribute('data-href') ?? anchor?.getAttribute('href') ?? '').trim();
  const holder = el?.closest<HTMLElement>('[data-message-id]') ?? null;
  const text = selection?.toString().trim() ?? '';
  const inside = holder !== null && selection !== null && selection.rangeCount > 0 && text !== ''
    && holder.contains(selection.getRangeAt(0).startContainer) && holder.contains(selection.getRangeAt(selection.rangeCount - 1).endContainer);
  const editable = editableOf(el);
  return {
    at: el,
    editable,
    link: editable !== null || href === '' || href === '#' ? null : href,
    image: el instanceof HTMLImageElement,
    selection: text,
    selectedHere: el !== null && text !== '' && selection !== null && selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(el),
    message: holder === null ? null : {
      chat: holder.closest<HTMLElement>('[data-chat]')?.dataset.chat ?? holder.dataset.chat ?? '',
      id: holder.dataset.messageId ?? '',
      text: inside ? text : '',
      selected: inside,
    },
  };
}

/** The sections of the menu at an element; [] — no menu of the app here (the browser's, or none). */
export function menuFor(el: Element | null, selection: Selection | null, env: MenuEnv, spelling: Spelling | null = null): MenuSections {
  const target = targetOf(el, selection);
  if (target.editable !== null) {
    if (env.edit === null) {
      return [];
    }
    const edit = env.edit;
    const words = spelling === null ? [] : spelling.suggestions.map(w => ({ label: w, run: () => edit.replaceMisspelling(w) }));
    return [
      ...(words.length > 0 ? [words] : []),
      [
        { label: t('menu.cut'), icon: 'i-lucide-scissors', run: () => edit.edit('cut') },
        { label: t('menu.copy'), icon: 'i-lucide-copy', run: () => edit.edit('copy') },
        { label: t('menu.paste'), icon: 'i-lucide-clipboard', run: () => edit.edit('paste') },
        { label: t('menu.selectAll'), icon: 'i-lucide-text-select', run: () => edit.edit('selectAll') },
      ],
    ];
  }
  // what the click was most likely for comes first: the address of a link, then the selected text it landed on
  const text = target.selection;
  const copy: MenuItem[] = text === '' ? [] : [{ label: t('menu.copy'), icon: 'i-lucide-copy', run: () => (env.edit === null ? env.copyText(text) : env.edit.edit('copy')) }];
  const lead: MenuItem[] = target.selectedHere ? copy : [];
  if (target.link !== null) {
    const url = target.link;
    const open = env.openLink;
    lead.unshift({ label: t('menu.copyLink'), icon: 'i-lucide-link', run: () => env.copyText(url) });
    lead.push(...(open === null ? [] : [{ label: t('menu.openLink'), icon: 'i-lucide-external-link', run: () => open(url) }]));
  }
  let holder: Element | null = el;
  while (holder !== null && !own.has(holder)) {
    holder = holder.parentElement;
  }
  const edit = env.edit;
  return [
    lead,
    ...(holder === null ? [] : own.get(holder)!(target)),
    target.image && edit !== null ? [{ label: t('menu.copyImage'), icon: 'i-lucide-image', run: () => edit.copyImage() }] : [],
    target.selectedHere ? [] : copy,
  ].filter(s => s.length > 0);
}
