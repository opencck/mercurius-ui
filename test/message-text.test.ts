import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import MessageText from '../src/components/MessageText.js';
import { provideRender, tokensOf } from '../src/render/index.js';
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

  it('colours code once it is whole, without markup from the code and without moving a line', async () => {
    const text = '```ts\nimport a from "<b>x</b>";\n\nconst b = 1;\n```';
    const view = mount(MessageText, { props: { text, streaming: true } });
    await tokensOf('warm', 'typescript');
    await nextTick();
    const shape = (): string[] => view.findAll('.m-code-line').map(l => l.element.textContent);
    const plain = shape();
    expect(plain).toEqual(['import a from "<b>x</b>";\n', '\n', 'const b = 1;']);
    expect(view.find('.m-code-line span').exists(), 'more of it may come').toBe(false);

    await view.setProps({ streaming: false });
    await vi.waitFor(() => expect(view.find('.m-code-line span').exists()).toBe(true));
    expect(shape()).toEqual(plain);
    expect(view.get('.m-code-line span').classes().join(' ')).toMatch(/^m-s-[a-z]+$/);
    expect(view.get('.m-code-line span').attributes('style')).toBeUndefined();
    expect(view.find('pre b').exists()).toBe(false);
  });

  it('asks for the colours of a block only when it comes near the screen', async () => {
    let come: (() => void) | null = null;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
        come = () => cb([{ isIntersecting: true }]);
      }
      observe(): void { /* told by hand */ }
      disconnect(): void { /* nothing to stop */ }
    });
    const view = mount(MessageText, { props: { text: '```ts\nconst far = 1;\n```' } });
    await tokensOf('warm again', 'typescript');
    await new Promise(r => setTimeout(r, 50));
    expect(view.find('.m-code-line span').exists()).toBe(false);
    come!();
    await vi.waitFor(() => expect(view.find('.m-code-line span').exists()).toBe(true));
    vi.unstubAllGlobals();
  });

  it('draws a diff by files, with numbers, signs and counts', () => {
    const view = mount(MessageText, { props: { text: '```diff\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -2,2 +2,2 @@\n keep\n-old\n+new\n```' } });
    expect(view.get('[data-diff="src/a.ts"] .m-diff-head').text()).toBe('src/a.ts +1 −1');
    expect(view.findAll('.m-diff .m-code-line').map(l => [l.attributes('data-no'), l.attributes('data-sign'), l.text()])).toEqual([['2', ' ', 'keep'], ['3', '-', 'old'], ['3', '+', 'new']]);
  });

  it('shows the beginning of a long block and the rest on a press', async () => {
    const code = Array.from({ length: 50 }, (_, i) => 'line ' + String(i)).join('\n');
    const view = mount(MessageText, { props: { text: '```\n' + code + '\n```' } });
    expect(view.findAll('.m-code-line')).toHaveLength(30);
    expect(view.get('[data-code-more]').text()).toBe('… +20 lines');
    await view.get('[data-code-more]').trigger('click');
    expect(view.findAll('.m-code-line')).toHaveLength(50);
  });

  it('copies a path named in the answer on a press', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const view = mount(MessageText, { props: { text: 'see `src/app/a.ts:12` and `const`' } });
    expect(view.findAll('[data-path]')).toHaveLength(1);
    await view.get('[data-path]').trigger('click');
    expect(writeText).toHaveBeenCalledWith('src/app/a.ts:12');
    vi.unstubAllGlobals();
  });
});
