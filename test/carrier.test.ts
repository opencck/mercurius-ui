import { mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, provide, ref } from 'vue';
import LinkConfirm from '../src/components/LinkConfirm.vue';
import { CAPABILITIES, externalUrl, NO_CAPABILITIES, useCapabilities, useLinkConfirm, type Capabilities } from '../src/carrier.js';
import { useLang } from '../src/i18n.js';

const global = { plugins: [ui] };

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

describe('externalUrl', () => {
  it('takes http and https addresses only', () => {
    expect(externalUrl('https://example.org/a?b=1')).toBe('https://example.org/a?b=1');
    expect(externalUrl('http://example.org')).toBe('http://example.org/');
    expect(externalUrl('javascript:alert(1)')).toBeNull();
    expect(externalUrl('file:///etc/passwd')).toBeNull();
    expect(externalUrl('data:text/html,x')).toBeNull();
    expect(externalUrl('//example.org')).toBeNull();
    expect(externalUrl('not an address')).toBeNull();
  });
});

describe('useCapabilities', () => {
  it('is none of them when the carrier gave nothing, and what the carrier gave otherwise', () => {
    let seen: Capabilities | null = null;
    const Child = defineComponent({ setup() { const c = useCapabilities(); return () => { seen = c.value; return h('i'); }; } });
    mount(Child);
    expect(seen).toEqual(NO_CAPABILITIES);

    const given = ref<Capabilities>({ ...NO_CAPABILITIES, install: true });
    const Parent = defineComponent({ setup() { provide(CAPABILITIES, given); return () => h(Child); } });
    mount(Parent);
    expect(seen!.install).toBe(true);
  });
});

describe('useLinkConfirm', () => {
  it('opens the address only after the person agreed', () => {
    const open = vi.fn();
    const links = useLinkConfirm(open);
    links.ask('https://example.org/x');
    expect(links.request.value).toEqual({ url: 'https://example.org/x', host: 'example.org' });
    expect(open).not.toHaveBeenCalled();

    links.confirm();
    expect(open).toHaveBeenCalledWith('https://example.org/x');
    expect(links.request.value).toBeNull();
  });

  it('opens nothing on cancel, and never asks about an address that is not http(s)', () => {
    const open = vi.fn();
    const links = useLinkConfirm(open);
    links.ask('https://example.org');
    links.cancel();
    links.confirm();
    links.ask('javascript:alert(1)');
    expect(links.request.value).toBeNull();
    links.confirm();
    expect(open).not.toHaveBeenCalled();
  });
});

describe('LinkConfirm', () => {
  it('shows the host and the whole address, and opens on the button', async () => {
    const open = vi.fn();
    const links = useLinkConfirm(open);
    mount(LinkConfirm, { props: { links, question: 'Open this address in a new tab?' }, global, attachTo: document.body });
    links.ask('https://evil.example/path?q=1');
    await nextTick();
    await nextTick();

    const box = document.body.querySelector<HTMLElement>('[data-link-confirm]');
    expect(box?.textContent).toContain('evil.example');
    expect(box?.textContent).toContain('https://evil.example/path?q=1');
    expect(document.body.textContent).toContain('Open this address in a new tab?');

    document.body.querySelector<HTMLElement>('[data-link-open]')!.click();
    expect(open).toHaveBeenCalledWith('https://evil.example/path?q=1');
  });

  it('cancels on its button', async () => {
    const open = vi.fn();
    const links = useLinkConfirm(open);
    mount(LinkConfirm, { props: { links }, global, attachTo: document.body });
    links.ask('https://example.org');
    await nextTick();
    await nextTick();

    document.body.querySelector<HTMLElement>('[data-link-cancel]')!.click();
    expect(links.request.value).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
});
