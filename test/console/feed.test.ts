import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImages } from '../../src/app/images.js';
import { factsOf, mediaOf, partsOf } from '../../src/app/parts.js';
import ConsoleAttachment from '../../src/console/ConsoleAttachment.vue';
import { HOVER_AFTER } from '../../src/console/preview.js';
import { callOf, stepRows } from '../../src/console/steps.js';
import type { FileRef } from '../../src/protocol/index.js';
import type { Step } from '../../src/state/index.js';
import { message } from '../chat/fake-session.js';

const file = (over: Partial<FileRef> = {}): FileRef => ({ name: 'a.bin', mime: null, size: 0, file: 'f1', ...over });
const steps = (states: string): Step[] => [...states].map((s, i) => ({ id: 't' + String(i), title: 'read(' + String(i) + ')', state: s === 'd' ? 'done' : s === 'x' ? 'failed' : 'running' }));
const shape = (states: string, live: boolean): string => stepRows(steps(states), live).map(r => (r.kind === 'fold' ? String(r.steps.length) : r.step.state[0])).join(' ');

// spec: brief/client-app.md#одно-содержимое-два-представления (main repository)
describe('the parts of a message', () => {
  it('tells the kind of a file by what the messenger called it, its type and its name', () => {
    const kinds: [Partial<FileRef>, string][] = [
      [{ name: 'a.png' }, 'image'], [{ mime: 'image/jpeg' }, 'image'], [{ mime: 'image/tiff', name: 'a.tiff' }, 'file'], [{ kind: 'voice' }, 'audio'],
      [{ name: 'a.mp3' }, 'audio'], [{ kind: 'video_note' }, 'video'], [{ mime: 'video/mp4' }, 'video'], [{ kind: 'document', name: 'a.pdf' }, 'file'],
      [{ name: 'a.zip' }, 'file'], [{ kind: 'sticker', name: 'x' }, 'unknown'],
    ];
    for (const [f, kind] of kinds) {
      expect(mediaOf(file(f)), JSON.stringify(f)).toBe(kind);
    }
  });

  it('lists them in the order they are read, and only those there are', () => {
    expect(partsOf(message('m', { text: 'hi' })).map(p => p.kind)).toEqual(['text']);
    expect(partsOf(message('m', { text: '', files: [file(), file()] })).map(p => p.kind)).toEqual(['media', 'media']);
    expect(partsOf(message('m', { replyTo: 'x', buttons: [[{ text: 'a', data: 'b' }]], files: [file()] })).map(p => p.kind)).toEqual(['reply', 'text', 'media', 'buttons']);
  });

  it('says what is known of a file', () => {
    const of = (f: Partial<FileRef>): string => factsOf(file(f), 'B KB MB GB').join(' · ');
    expect(of({})).toBe('');
    expect(of({ size: 512 })).toBe('512 B');
    expect(of({ size: 245_760 })).toBe('240 KB');
    expect(of({ size: 1_258_291, duration: 102 })).toBe('1:42 · 1.2 MB');
  });
});

// spec: brief/client-app.md#шаги-в-консоли (main repository)
describe('the steps the console folds', () => {
  it('folds finished steps side by side; a failed one and a lone one stay lines', () => {
    expect(shape('ddd', false)).toBe('3');
    expect(shape('d', false)).toBe('d');
    expect(shape('ddxdd', false)).toBe('2 f 2');
    expect(shape('ddxd', false)).toBe('2 f d');
  });

  it('keeps the last two finished while the turn goes on', () => {
    expect(shape('dd', true)).toBe('d d');
    expect(shape('dddd', true)).toBe('2 d d');
    expect(shape('ddddr', true)).toBe('2 d d r');
    expect(shape('ddd', true), 'one is not folded alone').toBe('d d d');
    expect(shape('dddxd', true)).toBe('3 f d');
  });

  it('reads a call out of a title', () => {
    expect(callOf('terminal(docker ps)')).toEqual({ name: 'terminal', target: 'docker ps' });
    expect(callOf('Looking for (something)')).toBeNull();
  });
});

// spec: brief/client-app.md#вложения-в-консоли (main repository)
describe('a file in the console', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });
  const global = { plugins: [ui] };
  function pictures() {
    const waiting: ((b: Blob) => void)[] = [];
    const asked: string[] = [];
    const images = createImages((_c, f) => {
      asked.push(f);
      return Promise.resolve('/' + f);
    }, () => new Promise(done => waiting.push(done)), { make: () => 'blob:x/' + String(asked.length), revoke: () => undefined });
    return { images, asked, finish: () => waiting.shift()!(new Blob(['x'])) };
  }
  const card = (): Element | null => document.body.querySelector('[data-console-preview]');

  it('shows a picture where the pointer rests, loading one at a time', async () => {
    const { images, asked, finish } = pictures();
    const rows = ['one', 'two'].map(n => mount(ConsoleAttachment, { props: { chat: 'c', file: file({ name: n + '.png', file: n, size: 2048 }), media: 'image', images, pinned: false }, global, attachTo: document.body }));
    const line = (i: number) => rows[i]!.get('[data-console-file-line]');
    expect(line(0).text()).toContain('one.png · 2.0 KB');
    await line(0).trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(HOVER_AFTER - 50);
    await line(0).trigger('pointerleave');
    vi.advanceTimersByTime(1000);
    expect(asked, 'passing over loads nothing').toEqual([]);

    await line(0).trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(HOVER_AFTER);
    await flushPromises();
    expect(asked).toEqual(['one']);
    expect(card()?.textContent).toContain('one.png');
    await line(0).trigger('pointerleave');
    expect(card()).toBeNull();
    await line(1).trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(HOVER_AFTER);
    await flushPromises();
    expect(asked, 'the second waits for the first').toEqual(['one']);
    finish();
    await flushPromises();
    expect(asked).toEqual(['one', 'two']);
    finish();
    await flushPromises();
    expect(card()?.querySelector('img')).not.toBeNull();
    rows.forEach(r => r.unmount());
    expect(card(), 'it goes with its line').toBeNull();
  });

  it('pins on a press and opens on the next; a finger has no hover', async () => {
    const { images, finish } = pictures();
    const view = mount(ConsoleAttachment, { props: { chat: 'c', file: file({ name: 'a.png' }), media: 'image', images, pinned: false }, global, attachTo: document.body });
    const line = view.get('[data-console-file-line]');
    await line.trigger('pointerenter', { pointerType: 'touch' });
    vi.advanceTimersByTime(1000);
    expect(card()).toBeNull();
    await line.trigger('click');
    expect(view.emitted('toggle')).toHaveLength(1);
    await view.setProps({ pinned: true });
    await flushPromises();
    finish();
    await flushPromises();
    expect(view.find('img[data-console-image]').exists()).toBe(true);
    await line.trigger('click');
    expect(view.emitted('view')?.[0]?.[0]).toMatchObject({ name: 'a.png' });
    await view.get('[data-console-unpin]').trigger('click');
    expect(view.emitted('toggle')).toHaveLength(2);
    view.unmount();
  });

  it('loads no sound by a hover, shows its words at once, and saves another file', async () => {
    const { images, asked } = pictures();
    const voice = mount(ConsoleAttachment, { props: { chat: 'c', file: file({ kind: 'voice', duration: 42, transcript: 'buy milk' }), media: 'audio', images, pinned: false }, global, attachTo: document.body });
    expect(voice.text()).toContain('0:42');
    expect(voice.get('[data-transcript]').text()).toContain('buy milk');
    await voice.get('[data-console-file-line]').trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(1000);
    await flushPromises();
    expect(asked).toEqual([]);
    voice.unmount();

    const download = vi.fn();
    const doc = file({ name: 'a.pdf' });
    const saved = mount(ConsoleAttachment, { props: { chat: 'c', file: doc, media: 'file', images, pinned: false, download }, global });
    await saved.get('[data-console-file-line]').trigger('click');
    expect(download).toHaveBeenCalledWith('c', doc);
    const picture = file({ name: 'a.png' });
    const image = mount(ConsoleAttachment, { props: { chat: 'c', file: picture, media: 'image', images, pinned: false, download }, global });
    await image.get('[data-console-download]').trigger('click');
    expect(download, 'a picture is saved without being opened').toHaveBeenLastCalledWith('c', picture);
    expect(image.emitted('toggle')).toBeUndefined();
    expect(saved.find('[data-console-download]').exists()).toBe(true);
    const named = mount(ConsoleAttachment, { props: { chat: 'c', file: file({ name: 'x', kind: 'sticker' }), media: 'unknown', pinned: false }, global });
    expect(named.get('[data-console-file-line]').element.tagName, 'nothing to press').toBe('P');
    expect(named.text()).toContain('◇');
    expect(named.find('[data-console-download]').exists(), 'this carrier saves nothing').toBe(false);
  });
});
