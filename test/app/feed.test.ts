import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { useFeed } from '../../src/app/feed.js';
import { sendStarted } from '../../src/state/index.js';
import { chat, fakeSession } from '../chat/fake-session.js';

type Feed = ReturnType<typeof useFeed>;

/** A feed over a list whose heights the test sets: there is no layout here. */
async function setup() {
  const session = fakeSession({ chats: [chat('ws:c1')] });
  let feed!: Feed;
  const size = { scroll: 1000, view: 500, top: 0 };
  const wrapper = mount(defineComponent({
    setup() {
      feed = useFeed({ session, chat: () => 'ws:c1', guess: 60 });
      return () => h('div', { ref: feed.list });
    },
  }), { attachTo: document.body });
  const el = wrapper.element as HTMLElement;
  Object.defineProperties(el, {
    scrollHeight: { get: () => size.scroll, configurable: true },
    clientHeight: { get: () => size.view, configurable: true },
    scrollTop: { get: () => size.top, set: (v: number) => { size.top = Math.max(0, Math.min(v, size.scroll - size.view)); }, configurable: true },
  });
  await nextTick();
  feed.toBottom();
  await feed.onScroll();
  return { session, feed, size, wrapper, el };
}

// spec: brief/client-app.md#вид-чат (main repository)
describe('the end of a chat', () => {
  it('is kept when the messages just drawn turn out higher than guessed', async () => {
    const s = await setup();
    expect(s.size.top).toBe(500);
    s.size.scroll = 6000;
    // the event of the feed's own scroll comes when the heights have changed already
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(true);
    expect(s.size.top).toBe(5500);
    s.wrapper.unmount();
  });

  it('is left when the person scrolls up, and taken again at the bottom', async () => {
    const s = await setup();
    s.el.dispatchEvent(new WheelEvent('wheel', { deltaY: -200 }));
    s.size.top = 300;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(false);
    s.size.scroll = 2000;
    s.size.top = 400;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value, 'further down is not yet the end').toBe(false);
    expect(s.size.top).toBe(400);
    s.size.top = 1500;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(true);
    s.wrapper.unmount();
  });

  it('is kept when the height goes down and comes back while messages are measured', async () => {
    const s = await setup();
    s.size.scroll = 6000;
    s.feed.toBottom();
    // the browser clamped the place at a lower height, and the list is as high as before when the event comes
    s.size.top = 4000;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(true);
    expect(s.size.top).toBe(5500);
    s.wrapper.unmount();
  });

  it('is left by a search in the page, which moves a list that stands still', async () => {
    const s = await setup();
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    s.size.top = 100;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(false);
    expect(s.size.top).toBe(100);
    now.mockRestore();
    s.wrapper.unmount();
  });

  it('is kept when the answer being written gives way to its message', async () => {
    const s = await setup();
    s.size.scroll = 6000;
    s.feed.toBottom();
    // the draft is gone: the browser clamps the place, and the message is drawn before the event of the scroll comes
    s.size.top = 1200;
    s.size.scroll = 5000;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(true);
    expect(s.size.top).toBe(4500);
    s.wrapper.unmount();
  });

  it('is reached by a person whose way down draws higher messages', async () => {
    const s = await setup();
    const el = s.el;
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }));
    s.size.top = 100;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(false);
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 400 }));
    s.size.top = 500;
    s.size.scroll = 3000;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(true);
    expect(s.size.top).toBe(2500);
    s.wrapper.unmount();
  });

  it('is left by the wheel even while the heights change', async () => {
    const s = await setup();
    s.el.dispatchEvent(new WheelEvent('wheel', { deltaY: -300 }));
    s.size.top = 200;
    s.size.scroll = 1400;
    await s.feed.onScroll();
    expect(s.feed.atBottom.value).toBe(false);
    expect(s.size.top).toBe(200);
    s.wrapper.unmount();
  });

  it('is shown when the person sends a message from higher up', async () => {
    const s = await setup();
    s.size.top = 200;
    await s.feed.onScroll();
    s.session.state.value = sendStarted(s.session.state.value, 'main', { chat: 'ws:c1', text: 'hi', clientId: 'k1' });
    await flushPromises();
    expect(s.feed.atBottom.value).toBe(true);
    expect(s.size.top).toBe(500);
    s.wrapper.unmount();
  });
});
