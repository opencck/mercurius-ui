import { afterEach, describe, expect, it, vi } from 'vitest';
import { menuFor, provideMenu, targetOf, type MenuEnv } from '../../src/app/context-menu.js';
import { useLang } from '../../src/i18n.js';

afterEach(() => {
  document.body.innerHTML = '';
  window.getSelection()?.removeAllRanges();
  useLang('en');
});

const html = (s: string): HTMLElement => {
  document.body.innerHTML = s;
  return document.body;
};

const select = (from: Node, to: Node = from): void => {
  const range = document.createRange();
  range.setStart(from, 0);
  range.setEnd(to, to.textContent?.length ?? 0);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
};

const env = (over: Partial<MenuEnv> = {}): MenuEnv => ({ edit: null, openLink: vi.fn(), copyText: vi.fn(), ...over });
const labels = (sections: { label: string }[][]): string[][] => sections.map(s => s.map(i => i.label));

describe('what the right button landed on', () => {
  it('takes a field over the link around it', () => {
    const root = html('<a href="https://a.example"><input id="i"></a>');
    const t = targetOf(root.querySelector('#i'), window.getSelection());
    expect(t.editable).not.toBeNull();
    expect(t.link).toBeNull();
  });

  it('gives a selection to a message only when the whole of it is inside that message', () => {
    const root = html('<div data-message-id="m1" data-chat="ws:c1"><p id="a">first</p></div><div data-message-id="m2" data-chat="ws:c1"><p id="b">second</p></div>');
    const a = root.querySelector('#a')!;
    select(a.firstChild!);
    expect(targetOf(a, window.getSelection()).message).toEqual({ chat: 'ws:c1', id: 'm1', text: 'first', selected: true });
    select(a.firstChild!, root.querySelector('#b')!.firstChild!);
    const across = targetOf(a, window.getSelection());
    expect(across.message?.selected).toBe(false);
    expect(across.selection).toBe('firstsecond');
  });
});

describe('the menu of a place', () => {
  it('leaves a field to the menu of the browser where the carrier has no edit commands', () => {
    html('<textarea id="t"></textarea>');
    expect(menuFor(document.querySelector('#t'), window.getSelection(), env())).toEqual([]);
  });

  it('gives a field the edit commands of the carrier and the words of the spelling', () => {
    html('<textarea id="t"></textarea>');
    const edit = { edit: vi.fn(), replaceMisspelling: vi.fn(), copyImage: vi.fn() };
    const sections = menuFor(document.querySelector('#t'), window.getSelection(), env({ edit }), { word: 'helo', suggestions: ['hello', 'help'] });
    expect(labels(sections)).toEqual([['hello', 'help'], ['Cut', 'Copy', 'Paste', 'Select all']]);
    sections[1]![2]!.run();
    expect(edit.edit).toHaveBeenCalledWith('paste');
    sections[0]![0]!.run();
    expect(edit.replaceMisspelling).toHaveBeenCalledWith('hello');
  });

  it('copies and opens a link — opening through the confirmation of the app', () => {
    html('<a id="l" href="https://a.example/x">x</a>');
    const e = env();
    const sections = menuFor(document.querySelector('#l'), window.getSelection(), e);
    expect(labels(sections)).toEqual([['Copy the link', 'Open the link']]);
    sections[0]![0]!.run();
    sections[0]![1]!.run();
    expect(e.openLink).toHaveBeenCalledWith('https://a.example/x');
    expect(e.copyText).toHaveBeenCalledWith('https://a.example/x');
  });

  // a link of a message has no href: it opens only through the app, its address is kept beside it
  it('knows a link of a message and puts copying it above the menu of the message', () => {
    const root = html('<div id="row"><a id="l" class="m-md-link" data-href="https://a.example/y">y</a></div>');
    provideMenu(root.querySelector('#row')!, () => [[{ label: 'Reply', run: vi.fn() }]]);
    const e = env();
    const sections = menuFor(root.querySelector('#l'), window.getSelection(), e);
    expect(labels(sections)).toEqual([['Copy the link', 'Open the link'], ['Reply']]);
    sections[0]![0]!.run();
    expect(e.copyText).toHaveBeenCalledWith('https://a.example/y');
  });

  it('on a link inside a selection offers the link, then the selected text', () => {
    const root = html('<p id="p">see <a id="l" data-href="https://a.example/y">y</a></p>');
    select(root.querySelector('#l')!.firstChild!);
    expect(labels(menuFor(root.querySelector('#l'), window.getSelection(), env()))).toEqual([['Copy the link', 'Copy', 'Open the link']]);
  });

  it('keeps the own menu of an element first when the text is selected elsewhere', () => {
    const root = html('<div id="row">Chat</div><p id="p">text</p>');
    provideMenu(root.querySelector('#row')!, () => [[{ label: 'Rename', run: vi.fn() }]]);
    select(root.querySelector('#p')!.firstChild!);
    expect(labels(menuFor(root.querySelector('#row'), window.getSelection(), env()))).toEqual([['Rename'], ['Copy']]);
  });

  it('puts copying the selected text above the own menu of an element', () => {
    const root = html('<div id="row"><span id="s">Notes</span></div>');
    const run = vi.fn();
    provideMenu(root.querySelector('#row')!, () => [[{ label: 'Rename', run }]]);
    select(root.querySelector('#s')!.firstChild!);
    const sections = menuFor(root.querySelector('#s'), window.getSelection(), env());
    expect(labels(sections)).toEqual([['Copy'], ['Rename']]);
  });

  it('has no menu where nothing is to be done', () => {
    html('<div id="x">plain</div>');
    expect(menuFor(document.querySelector('#x'), window.getSelection(), env())).toEqual([]);
  });
});
