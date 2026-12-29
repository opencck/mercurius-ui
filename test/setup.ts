// Icons come from the bundled Lucide set, as in Storybook: without it Iconify would fetch them from its API
// during the tests.
import { addCollection } from '@iconify/vue';
import { icons } from '@iconify-json/lucide';

addCollection(icons);

// jsdom lays nothing out: the feed of a chat and the tree of files get the size of a window, so a virtual list draws a screenful.
for (const side of typeof HTMLElement === 'undefined' ? [] : ['clientHeight', 'clientWidth'] as const) {
  const base = Object.getOwnPropertyDescriptor(HTMLElement.prototype, side) ?? Object.getOwnPropertyDescriptor(Element.prototype, side);
  Object.defineProperty(HTMLElement.prototype, side, {
    configurable: true,
    get(this: HTMLElement): number {
      return this.hasAttribute('data-chat-feed') || this.hasAttribute('data-console-feed') || this.hasAttribute('data-file-tree') ? 800 : (base?.get?.call(this) as number | undefined) ?? 0;
    },
  });
}

// nothing is laid out, so nothing ever comes into view: without the observer a block of code counts as seen at once
Reflect.deleteProperty(globalThis, 'IntersectionObserver');
