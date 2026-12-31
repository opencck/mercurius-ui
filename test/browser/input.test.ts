import { describe, expect, it, vi } from 'vitest';
import { addressOf, changeEvents, createSender, keyDeed, pointOf, textEvents, wheelOf } from '../../src/browser/input.js';
import { createFrames } from '../../src/browser/frames.js';
import { contextOfPlace, tabOfLink, tabOfParameter } from '../../src/app/tab-links.js';
import { decodeBrowserFrame, decodeBrowserPath, decodeBrowserTabs, type BrowserEvent, type BrowserFrame } from '../../src/protocol/index.js';

const key = (o: Partial<KeyboardEvent> & { altGraph?: boolean }) => ({ type: 'keydown', key: '', code: '', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...o });

// spec: brief/internet.md#управление-вкладкой (main repository)
describe('what a person does with the picture of a tab', () => {
  it('finds the point of the page under the point of the screen', () => {
    const box = { left: 100, top: 50, width: 640, height: 450 };
    expect(pointOf(box, 420, 275)).toEqual({ x: 640, y: 450 });
    expect(pointOf(box, 99, 275)).toBeNull();
    expect(pointOf(box, 740, 275)).toBeNull();
    expect(pointOf(box, 2000, 0, true), 'a drag that went out').toEqual({ x: 1279, y: 0 });
    expect(pointOf({ ...box, width: 0 }, 1, 1)).toBeNull();
  });

  it('tells keys for the page from deeds of the panel', () => {
    expect(keyDeed(key({ key: 'ф', code: 'KeyA', ctrlKey: true }))).toEqual({ is: 'send', event: { type: 'key', kind: 'down', key: 'ф', code: 'KeyA', mods: 2 } });
    expect(['KeyC', 'KeyX', 'KeyV', 'KeyR'].map(code => keyDeed(key({ key: 'x', code, ctrlKey: true }))?.is)).toEqual(['copy', 'cut', 'paste', 'reload']);
    expect(keyDeed(key({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }))).toEqual({ is: 'back' });
    expect([keyDeed(key({ key: 'Escape', code: 'Escape' }))?.is, keyDeed(key({ key: 'Escape', code: 'Escape', shiftKey: true }))?.is]).toEqual(['send', 'leave']);
    expect(keyDeed(key({ key: '€', code: 'KeyE', ctrlKey: true, altKey: true, altGraph: true }))).toEqual({ is: 'send', event: { type: 'text', text: '€' } });
    expect([keyDeed(key({ key: 'F12', code: 'F12' })), keyDeed(key({ key: 'Dead', code: 'Quote' })), keyDeed(key({ key: 'Unidentified' }))]).toEqual([null, null, null]);
  });

  it('reads the keyboard of a phone by how the text changed', () => {
    const names = (events: BrowserEvent[]) => events.map(e => (e.type === 'text' ? e.text : e.type === 'key' && e.kind === 'down' ? e.key : ''));
    expect(names(changeEvents('  ', '  при'))).toEqual(['при']);
    expect(names(changeEvents('  приет', '  привет')).filter(n => n !== '')).toEqual(['Backspace', 'Backspace', 'вет']);
    expect(names(changeEvents('  ', ' ')).filter(n => n !== '')).toEqual(['Backspace']);
    expect(names(changeEvents('  ', '  a\nb')).filter(n => n !== '')).toEqual(['a', 'Enter', 'b']);
  });

  it('cuts a long text without breaking a letter', () => {
    const events = textEvents('я'.repeat(3999) + '😀' + 'z');
    expect(events.map(e => (e.type === 'text' ? e.text.length : 0))).toEqual([3999, 3]);
    expect(textEvents('')).toEqual([]);
  });

  it('sends packs one after another and joins the moves that wait', async () => {
    const packs: BrowserEvent[][] = [];
    let free = (): void => undefined;
    const sender = createSender((events) => {
      packs.push(events);
      return new Promise<void>((r) => { free = r; });
    }, fn => fn());
    const move = (x: number): BrowserEvent => ({ type: 'mouse', kind: 'move', x, y: 1 });
    sender.send([move(1)]);
    sender.send([move(2), move(3), { type: 'mouse', kind: 'wheel', x: 3, y: 1, dy: 10 }, { type: 'mouse', kind: 'wheel', x: 3, y: 1, dy: 5 }, { type: 'text', text: 'a' }]);
    expect(packs).toEqual([[move(1)]]);
    free();
    await vi.waitFor(() => expect(packs).toHaveLength(2));
    expect(packs[1]).toEqual([move(3), { type: 'mouse', kind: 'wheel', x: 3, y: 1, dx: 0, dy: 15 }, { type: 'text', text: 'a' }]);
    sender.send([{ type: 'text', text: 'secret' }]);
    sender.stop();
    free();
    await new Promise(r => setTimeout(r, 5));
    expect(packs, 'what waited is gone').toHaveLength(2);
  });

  it('reads a wheel in lines and an address without a scheme', () => {
    expect(wheelOf({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toEqual({ dx: 0, dy: 120 });
    expect(['ya.ru/x', ' http://a.b ', ''].map(addressOf)).toEqual(['https://ya.ru/x', 'http://a.b', '']);
  });
});

describe('the frames of a tab', () => {
  const frame = (o: Partial<BrowserFrame>): BrowserFrame => ({ n: 0, jpeg: null, hash: '', state: null, text: '', ...o });

  it('asks each after the one before, says a trouble and stops at a tab that is gone', async () => {
    const answers: (BrowserFrame | { error: string; gone: boolean })[] = [frame({ n: 4, jpeg: 'AAAA', hash: 'h1' }), frame({ n: 4, hash: 'h1' }), frame({ n: 4, text: 'busy' }), frame({ n: 5, hash: 'h2' }), { error: 'no tab', gone: true }];
    const asked: [number, string][] = [];
    const said: [string, boolean][] = [];
    const pictures: string[] = [];
    createFrames((after, hash) => {
      asked.push([after, hash]);
      return Promise.resolve(answers.shift()!);
    }, { picture: j => pictures.push(j), state: () => undefined, said: (text, gone) => said.push([text, gone]) }, () => true, () => Promise.resolve());
    await vi.waitFor(() => expect(answers).toHaveLength(0));
    await new Promise(r => setTimeout(r, 5));
    expect(asked).toEqual([[0, ''], [4, 'h1'], [4, 'h1'], [4, 'h1'], [5, 'h2']]);
    expect(said).toEqual([['busy', false], ['', false], ['no tab', true]]);
    expect(pictures).toEqual(['AAAA']);
  });

  it('takes nothing of a page but text within bounds', () => {
    const got = decodeBrowserFrame({ n: 3, jpeg: '"><script>', hash: 'h', state: {
      url: 'https://a.example', title: 't'.repeat(900), windows: [{ n: 1, title: 'a', url: '', current: true }, 'x'], viewers: [{ who: 'Вера', control: true }], cursor: 'url(evil)', keyboard: 1, agent: 'BAD',
      ask: { id: 'q1', kind: 'field', type: 'select', label: 'City', value: '1', options: [{ value: '0', text: 'Омск' }, 5] }, download: { guid: '../x', name: 'a', state: 'completed' },
    } })!;
    expect([got.jpeg, got.state!.title.length, got.state!.cursor, got.state!.keyboard, got.state!.agent, got.state!.download]).toEqual([null, 200, 'default', false, null, null]);
    expect(got.state!.windows).toHaveLength(1);
    expect(got.state!.ask).toMatchObject({ kind: 'field', options: [{ value: '0', text: 'Омск', disabled: false }] });
    expect(decodeBrowserFrame({ n: 1, state: { ask: { id: 'q', kind: 'field', type: 'file' } } })!.state!.ask).toBeNull();
    expect([decodeBrowserPath({ url: '/api/app/files/abc_1' }), decodeBrowserPath({ url: 'https://evil.example/' }), decodeBrowserPath({ url: '/api/app/files/../x' })]).toEqual(['/api/app/files/abc_1', null, null]);
    expect(decodeBrowserTabs({ context: 'member:1', items: [{ id: 'a', steps: [{ op: 'human', ago: 1, who: 'Вера', acts: ['click', '<b>'] }] }] })!.items[0]!.steps[0]).toMatchObject({ who: 'Вера', acts: ['click'] });
  });
});

// spec: brief/internet.md#ссылка-на-вкладку (main repository)
describe('a link to a tab', () => {
  it('is read from both kinds of address of this agent', () => {
    const begin = ['https://t.me/some_bot?startapp=tab_', 'https://a.example/?tab='];
    expect(tabOfLink('https://t.me/some_bot?startapp=tab_c12_a1b2c3', begin)).toEqual({ place: 'c12', tab: 'a1b2c3' });
    expect(tabOfLink('https://a.example/?tab=a1b2c3&ctx=p', begin)).toEqual({ place: 'p', tab: 'a1b2c3' });
    for (const url of ['https://b.example/?tab=a1b2c3&ctx=p', 'https://a.example/?tab=a1&ctx=c0', 'https://a.example/?tab=a1&ctx=p&x=1', 'https://a.example/?tab=../x&ctx=p']) {
      expect(tabOfLink(url, begin), url).toBeNull();
    }
    expect([tabOfParameter('p_a1'), tabOfParameter('c5_A1'), tabOfParameter('a1')]).toEqual([{ place: 'p', tab: 'a1' }, null, null]);
    expect([contextOfPlace('p', 5), contextOfPlace('c12', 5)]).toEqual(['member:5', 'project:12']);
  });
});
