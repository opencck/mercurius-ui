import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import { canGoBack, goBack, hasUnsaved, useBack, useUnsaved } from '../../src/app/guards.js';

describe('the step back and the unsaved input', () => {
  it('takes the last active step and forgets a view that left the screen', async () => {
    const chat = ref(true);
    const panel = ref(false);
    const order: string[] = [];
    const View = defineComponent({
      setup() {
        useBack(() => chat.value, () => {
          order.push('chat');
          chat.value = false;
        });
        useBack(() => panel.value, () => {
          order.push('panel');
          panel.value = false;
        });
        useUnsaved(() => panel.value);
        return () => h('div');
      },
    });
    const w = mount(View);
    expect(canGoBack.value).toBe(true);
    panel.value = true;
    await nextTick();
    expect(hasUnsaved.value).toBe(true);
    expect(goBack()).toBe(true);
    expect(goBack()).toBe(true);
    expect(order).toEqual(['panel', 'chat']);
    expect(canGoBack.value).toBe(false);
    expect(goBack()).toBe(false);
    chat.value = true;
    w.unmount();
    expect(canGoBack.value).toBe(false);
    expect(hasUnsaved.value).toBe(false);
  });
});
