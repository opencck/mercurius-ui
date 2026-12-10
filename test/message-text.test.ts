import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import MessageText from '../src/components/MessageText.js';
import { provideRender } from '../src/render/index.js';
import { renderNodes } from '../src/render/vnodes.js';

// the real renderer, counted: each block component calls it once per render of its own
vi.mock('../src/render/vnodes.js', async (original) => {
  const real = await original<typeof import('../src/render/vnodes.js')>();
  return { ...real, renderNodes: vi.fn(real.renderNodes) };
});

/** Waits for the next animation frame and the render after it. */
async function frame(): Promise<void> {
  await new Promise(r => requestAnimationFrame(r));
  await nextTick();
}

describe('MessageText', () => {
  it('shows raw HTML of an answer as text and creates no element from it', () => {
    const view = mount(MessageText, { props: { text: '<img src=x onerror=alert(1)> <script>x()</script>\n\n<iframe src="https://e.org"></iframe>' } });

    expect(view.find('img').exists()).toBe(false);
    expect(view.find('script').exists()).toBe(false);
    expect(view.find('iframe').exists()).toBe(false);
    expect(view.text()).toContain('<script>x()</script>');
  });

  it('makes no anchor for javascript: and asks the application before opening a good link', async () => {
    const openLink = vi.fn();
    const view = mount(MessageText, { props: { text: '[bad](javascript:alert(1)) [good](https://example.org/a)', openLink } });

    expect(view.findAll('a')).toHaveLength(1);
    const a = view.get('a');
    expect(a.attributes('href')).toBeUndefined();
    expect(a.text()).toBe('good');
    await a.trigger('click');
    expect(openLink).toHaveBeenCalledWith('https://example.org/a');
    expect(view.text()).toContain('bad');
  });

  it('shows the address as text when there is nobody to ask', () => {
    const view = mount(MessageText, { props: { text: '[site](https://example.org/)' } });

    expect(view.find('a').exists()).toBe(false);
    expect(view.text()).toContain('https://example.org/');
  });

  it('shows only images the application resolves as its own files; the rest become text', () => {
    const resolveImage = (src: string): string | null => (src === 'attachment:1' ? 'blob:https://app.example/1' : null);
    const view = mount(MessageText, { props: { text: '![own](attachment:1) ![tracker](https://evil.example/p.png)', resolveImage } });

    const images = view.findAll('img');
    expect(images).toHaveLength(1);
    expect(images[0]?.attributes('src')).toBe('blob:https://app.example/1');
    expect(view.text()).toContain('tracker');
  });

  it('refuses an image address of a bad kind even from the resolver', () => {
    const view = mount(MessageText, { props: { text: '![x](attachment:1)', resolveImage: () => 'javascript:alert(1)' } });

    expect(view.find('img').exists()).toBe(false);
  });

  it('takes the handlers from provideRender', async () => {
    const openLink = vi.fn();
    const Host = defineComponent({
      setup() {
        provideRender({ openLink });
        return () => h(MessageText, { text: 'https://example.org/x' });
      },
    });
    const view = mount(Host);
    await view.get('a').trigger('click');

    expect(openLink).toHaveBeenCalledWith('https://example.org/x');
  });

  it('renders again only the last block while an answer streams', async () => {
    const spy = vi.mocked(renderNodes);
    const view = mount(MessageText, { props: { text: 'First block\n\n1. a\n\n2. b', streaming: true } });
    spy.mockClear();

    await view.setProps({ text: 'First block\n\n1. a\n\n2. b grows' });
    await frame();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(view.findAll('ol')).toHaveLength(1);
    expect(view.text()).toContain('First block');
    expect(view.text()).toContain('b grows');
  });

  it('draws a streaming answer at most once per animation frame', async () => {
    const view = mount(MessageText, { props: { text: 'a', streaming: true } });
    await view.setProps({ text: 'ab' });
    await view.setProps({ text: 'abc' });

    expect(view.text()).toBe('a');
    await frame();
    expect(view.text()).toBe('abc');
  });

  it('draws a long streaming answer at most every 100 ms', async () => {
    const long = 'x'.repeat(25_000);
    const view = mount(MessageText, { props: { text: long, streaming: true } });
    await view.setProps({ text: long + ' one' });
    await frame();
    expect(view.text()).toContain('one');

    await view.setProps({ text: long + ' one two' });
    await frame();
    expect(view.text()).not.toContain('two');
    await new Promise(r => setTimeout(r, 120));
    expect(view.text()).toContain('two');
  });

  it('draws the final text at once when the answer stops streaming', async () => {
    const view = mount(MessageText, { props: { text: 'a', streaming: true } });
    await view.setProps({ text: 'a done', streaming: false });

    expect(view.text()).toBe('a done');
  });

  it('keeps reference links of one message out of another', () => {
    const evil = mount(MessageText, { props: { text: '[Docs][r]\n\n[r]: https://evil.example/', openLink: () => {} } });
    const good = mount(MessageText, { props: { text: '[Docs][r]\n\n[r]: https://good.example/', openLink: () => {} } });

    expect(evil.get('a').attributes('data-href')).toBe('https://evil.example/');
    expect(good.get('a').attributes('data-href')).toBe('https://good.example/');
  });

  it('highlights code into spans without markup from the code', () => {
    const view = mount(MessageText, { props: { text: '```ts\nconst a = "<b>x</b>";\n```' } });

    expect(view.find('pre code span.hljs-keyword').exists()).toBe(true);
    expect(view.find('pre b').exists()).toBe(false);
    expect(view.get('pre').text()).toContain('<b>x</b>');
  });
});
