import ui from '@nuxt/ui/vue-plugin';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createImages, isTextFile, MAX_TEXT, mediaBound, textOf } from '../../src/app/images.js';
import { createViewer } from '../../src/app/viewer.js';
import type { FileRef, StepDetail } from '../../src/protocol/index.js';
import { WATCH_MS } from '../../src/viewer/watch.js';
import ViewerPanel from '../../src/viewer/ViewerPanel.vue';
import { chat, fakeSession, message } from '../chat/fake-session.js';

const global = { plugins: [ui], stubs: { UIcon: true } };
const info = (over: object = {}) => ({ tool: 'run_command', kind: 'command', target: 'make', note: 'exit 1', reason: '', group: 'command', fold: false, approved: false, detail: 7, ...over });
const steps = [{ id: 'a', title: 'a', state: 'done', info: info({ tool: 'read_file', fold: true, detail: 5 }) }, { id: 'b', title: 'b', state: 'failed', info: info() }];
const file = (name: string, over: object = {}): FileRef => ({ name, mime: null, size: 10, file: 'f1', ...over });
const bytes = (text: string | Uint8Array): Promise<Blob> => Promise.resolve(new Blob([text as never]));

function panel(o: { detail?: StepDetail | null; text?: string | Uint8Array; mode?: 'side' | 'over' | 'full' } = {}) {
  const session = fakeSession({ chats: [chat('ws:c1')], pages: { 'ws:c1': [message('m1', { steps } as never)] } });
  session.calls.stepDetail.mockResolvedValue(o.detail ?? null);
  const viewer = createViewer();
  const images = createImages(() => Promise.resolve('/t'), () => bytes(o.text ?? 'x'), { make: () => 'blob:x', revoke: () => undefined });
  const download = vi.fn();
  const view = mount(ViewerPanel, { props: { viewer, session, images, mode: o.mode ?? 'side', download }, global, attachTo: document.body });
  return { session, viewer, view, download };
}
const ofSteps = (focus: string | null = null) => ({ kind: 'steps', chat: 'ws:c1', message: 'm1', stream: null, focus }) as const;
const key = (k: string): KeyboardEvent => new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });

afterEach(() => {
  document.body.innerHTML = '';
});

// spec: brief/client-app.md#панель-просмотра (main repository)
describe('what the panel shows', () => {
  it('gives the keyboard back to where it was opened from, and goes with its chat', () => {
    const button = document.body.appendChild(document.createElement('button'));
    const viewer = createViewer();
    button.focus();
    viewer.open({ kind: 'code', chat: 'a', text: 'x', lang: '' });
    button.blur();
    viewer.keep('a');
    expect(viewer.target.value).not.toBeNull();
    viewer.close();
    expect(document.activeElement).toBe(button);
    viewer.open({ kind: 'code', chat: 'a', text: 'x', lang: '' });
    viewer.keep('b');
    expect(viewer.target.value).toBeNull();
  });

  it('opens the step named with the whole of it: the beginning, what was skipped, the end', async () => {
    const { session, viewer, view } = panel({ detail: { files: [], command: 'make', exit: 1, output: ['first'], total: 500, tail: ['last but one', 'last'] } });
    viewer.open(ofSteps('b'));
    await flushPromises();
    expect(session.calls.stepDetail.mock.calls).toEqual([['ws:c1', 7, true]]);
    expect(view.findAll('[data-console-output]').map(l => l.text())).toEqual(['first', 'last but one', 'last']);
    expect(view.get('[data-console-skipped]').text()).toContain('497');
    expect(view.get('[data-viewer-step="a"]').attributes('aria-expanded')).toBe('false');
    view.unmount();
  });

  // spec: brief/client-app.md#просмотр-скилла (main repository)
  it('opens a skill with its files in their folders, a file in the place of the text', async () => {
    const { session, viewer, view } = panel();
    viewer.open({ kind: 'skill', chat: '', project: 3, name: 'deploy' });
    await flushPromises();
    expect(session.calls.skill).toHaveBeenCalledWith(3, 'deploy', null);
    expect(view.get('[data-viewer-title]').text()).toBe('deploy');
    expect(view.get('[data-skill-text]').text()).toContain('Run it.');
    expect(view.get('[data-skill-header]').text()).toContain('python3');
    expect(view.findAll('[data-skill-file]').map(f => f.attributes('data-skill-file'))).toEqual(['SKILL.md', 'assets/a.png', 'references/a/deep.md', 'scripts/run.sh']);
    expect(view.findAll('[data-skill-folder]').map(f => f.text())).toEqual(['assets/', 'references/a/', 'scripts/']);
    await view.get('[data-skill-file="scripts/run.sh"]').trigger('click');
    await flushPromises();
    expect(view.get('[data-skill-text]').text()).toContain('echo scripts/run.sh');
    await view.get('[data-skill-file="assets/a.png"]').trigger('click');
    await flushPromises();
    expect(view.find('[data-skill-binary]').exists()).toBe(true);
    await view.get('[data-skill-file="SKILL.md"]').trigger('click');
    await flushPromises();
    expect(view.get('[data-skill-text]').text()).toContain('Run it.');
    viewer.keep('ws:c1');
    expect(viewer.target.value, 'it belongs to no chat').not.toBeNull();
    view.unmount();
  });

  it('opens a run of another messenger by its number, with the way to its chat', async () => {
    const { session, viewer, view } = panel({ detail: null });
    await view.setProps({ opensChats: true });
    session.calls.runSteps.mockResolvedValue({ chat: 'telegram:42', steps: [{ id: 's3', title: 'b', state: 'failed', info: info() }] } as never);
    session.calls.runStep.mockResolvedValue({ files: [], command: 'make', exit: 1, output: ['boom'], total: 1 });
    viewer.open({ kind: 'run', chat: '', run: 7, focus: 3 });
    await flushPromises();
    expect(session.calls.runSteps).toHaveBeenCalledWith(7);
    expect(session.calls.runStep).toHaveBeenCalledWith(7, 7);
    expect(session.calls.stepDetail).not.toHaveBeenCalled();
    expect(view.get('[data-console-output]').text()).toBe('boom');
    viewer.keep('ws:c1');
    expect(viewer.target.value, 'it belongs to no chat on the screen').not.toBeNull();
    await view.get('[data-viewer-chat]').trigger('click');
    expect(view.emitted('open')).toEqual([['telegram:42']]);
    await view.setProps({ here: 'telegram:42' });
    expect(view.find('[data-viewer-chat]').exists(), 'opened from a message of that very chat').toBe(false);
    viewer.keep(null);
    expect(viewer.target.value).toBeNull();
    view.unmount();
  });

  // spec: brief/client-app.md#панель-просмотра (main repository) — a run that goes on is watched, not read once
  it('watches a run that goes on: new steps come by themselves, until it ends or the panel is closed', async () => {
    vi.useFakeTimers();
    try {
      const { session, viewer, view } = panel();
      const done = (id: string) => ({ id, title: id, state: 'done', info: info({ fold: true, detail: 7 }) });
      const now = { id: 'r1', title: 'now', state: 'running', info: info({ detail: null }) };
      const ids = () => view.findAll('[data-viewer-step]').map(l => l.attributes('data-viewer-step'));
      session.calls.runSteps.mockResolvedValueOnce({ chat: null, going: true, steps: [now] } as never);
      viewer.open({ kind: 'run', chat: '', run: 7, focus: null });
      await flushPromises();
      expect(ids()).toEqual(['r1']);
      expect(view.get('[data-viewer-step="r1"]').attributes('data-state')).toBe('running');
      expect(view.get('[data-viewer-title]').text()).toContain('goes on');

      session.calls.runSteps.mockResolvedValueOnce({ chat: null, going: true, steps: [done('s1'), { ...now, id: 'r2' }] } as never);
      await vi.advanceTimersByTimeAsync(WATCH_MS);
      expect(ids()).toEqual(['s1', 'r2']);
      await view.get('[data-viewer-step="s1"]').trigger('click');

      session.calls.runSteps.mockResolvedValueOnce(null);
      await vi.advanceTimersByTimeAsync(WATCH_MS);
      expect(ids(), 'one refused reading takes nothing away').toEqual(['s1', 'r2']);

      session.calls.runSteps.mockResolvedValueOnce({ chat: null, going: false, steps: [done('s1'), done('s2')] } as never);
      await vi.advanceTimersByTimeAsync(WATCH_MS);
      expect(ids()).toEqual(['s1', 's2']);
      expect(view.get('[data-viewer-step="s1"]').attributes('aria-expanded'), 'what was opened stays open').toBe('true');
      expect(view.get('[data-viewer-title]').text()).not.toContain('goes on');
      await vi.advanceTimersByTimeAsync(WATCH_MS * 5);
      expect(session.calls.runSteps).toHaveBeenCalledTimes(4);

      session.calls.runSteps.mockResolvedValue({ chat: null, going: true, steps: [now] } as never);
      viewer.open({ kind: 'run', chat: '', run: 8, focus: null });
      await flushPromises();
      viewer.close();
      await vi.advanceTimersByTimeAsync(WATCH_MS * 5);
      expect(session.calls.runSteps, 'closed: nobody watches').toHaveBeenCalledTimes(5);
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the same of a run that is not there and of one of another member', async () => {
    const { viewer, view } = panel();
    viewer.open({ kind: 'run', chat: '', run: 8, focus: null });
    await flushPromises();
    expect(view.find('[data-viewer-none]').exists()).toBe(true);
    expect(view.find('[data-viewer-step]').exists()).toBe(false);
    view.unmount();
  });

  it('scrolls the panel alone to a step: the screen around it never moves', async () => {
    const around = vi.fn();
    Element.prototype.scrollIntoView = around;
    const { viewer, view } = panel({ mode: 'over' });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = (this as HTMLElement).dataset.viewerStep === 'b' ? 500 : 40;
      return { top, bottom: top + 20, left: 0, right: 0, width: 0, height: 20, x: 0, y: top, toJSON: () => ({}) };
    });
    viewer.open(ofSteps('b'));
    await flushPromises();
    expect(view.get('[data-viewer-scroll]').element.scrollTop).toBeGreaterThan(0);
    expect(around).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    view.unmount();
  });

  it('says in words that there are no details, the same for no right and for nothing kept', async () => {
    const { viewer, view } = panel({ detail: null });
    viewer.open(ofSteps());
    await flushPromises();
    expect(view.findAll('[data-viewer-step]')).toHaveLength(2);
    expect(view.findAll('.m-md-code-box')).toHaveLength(0);
    expect(view.find('[data-viewer-none]').exists()).toBe(true);
    view.unmount();
  });

  it('goes over the steps with the arrows and closes on Esc without letting it through', async () => {
    const { viewer, view } = panel();
    const through = vi.fn();
    document.body.addEventListener('keydown', through);
    viewer.open(ofSteps());
    await flushPromises();
    const root = view.get('[data-viewer]').element;
    expect(document.activeElement).toBe(root);
    root.dispatchEvent(key('ArrowDown'));
    expect((document.activeElement as HTMLElement).dataset.viewerStep).toBe('a');
    document.activeElement!.dispatchEvent(key('j'));
    expect((document.activeElement as HTMLElement).dataset.viewerStep).toBe('b');
    through.mockClear();
    document.body.dispatchEvent(key('Escape'));
    await nextTick();
    expect(through).not.toHaveBeenCalled();
    expect(view.find('[data-viewer]').exists()).toBe(false);
    document.body.dispatchEvent(key('Escape'));
    expect(through, 'nothing to close: the key goes on').toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keydown', through);
    view.unmount();
  });

  it('leaves Esc to an open menu and to a text being written in it', async () => {
    const { viewer, view } = panel();
    viewer.open(ofSteps());
    await flushPromises();
    const menu = document.body.appendChild(document.createElement('div'));
    menu.dataset.contextMenu = '';
    document.body.dispatchEvent(key('Escape'));
    menu.remove();
    const field = view.get('[data-viewer]').element.appendChild(document.createElement('textarea'));
    field.dispatchEvent(key('Escape'));
    await nextTick();
    expect(view.find('[data-viewer]').exists()).toBe(true);
    field.readOnly = true;
    field.dispatchEvent(key('Escape'));
    await nextTick();
    expect(view.find('[data-viewer]').exists()).toBe(false);
    view.unmount();
  });

  it('is put away by a press past it over the consoles, and by what opened it pressed again', async () => {
    const { viewer, view } = panel({ mode: 'over' });
    const past = document.body.appendChild(document.createElement('div'));
    const opener = document.body.appendChild(document.createElement('button'));
    opener.dataset.consoleWhole = '';
    const press = (el: Element) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    viewer.open(ofSteps('b'));
    await flushPromises();
    press(view.get('[data-viewer]').element);
    press(opener);
    const link = document.body.appendChild(document.createElement('a'));
    link.dataset.runLink = '';
    press(link);
    expect(viewer.target.value, 'a press inside, and of what opens it, is not one past it').not.toBeNull();
    press(past);
    expect(viewer.target.value).toBeNull();
    viewer.open(ofSteps('b'));
    viewer.open(ofSteps('a'));
    expect(viewer.target.value, 'another step is another thing').toMatchObject({ focus: 'a' });
    viewer.open(ofSteps('a'));
    expect(viewer.target.value).toBeNull();
    await view.setProps({ mode: 'side' });
    viewer.open(ofSteps());
    await flushPromises();
    press(past);
    expect(viewer.target.value, 'beside a chat it stays while the person works there').not.toBeNull();
    expect(view.get('[data-viewer-close]').text()).toContain('Close');
    view.unmount();
  });

  it('draws all the lines of code and names the language', async () => {
    const { viewer, view } = panel({ mode: 'over' });
    viewer.open({ kind: 'code', chat: 'ws:c1', text: 'a\n'.repeat(300), lang: 'ts' });
    await nextTick();
    expect(view.findAll('.m-code-line')).toHaveLength(300);
    expect(view.find('.m-code-more').exists()).toBe(false);
    expect(view.get('[data-viewer]').attributes('role')).toBe('dialog');
    view.unmount();
  });

  it('draws a text as text, and gives a card to what is none', async () => {
    const a = panel({ text: '<b onclick="x()">hi</b>' });
    a.viewer.open({ kind: 'file', chat: 'ws:c1', file: file('a.html') });
    await flushPromises();
    expect(a.view.get('.m-md-code').text()).toContain('<b onclick="x()">hi</b>');
    expect(a.view.find('.m-md-code b').exists()).toBe(false);
    a.view.unmount();
    const b = panel({ text: new Uint8Array([1, 0, 2]) });
    b.viewer.open({ kind: 'file', chat: 'ws:c1', file: file('data.json') });
    await flushPromises();
    expect(b.view.get('[data-viewer-card]').text()).toContain('data.json');
    await b.view.get('[data-viewer-download]').trigger('click');
    expect(b.download).toHaveBeenCalledTimes(1);
    b.view.unmount();
  });

  it('closes when its chat is taken away', async () => {
    const { session, viewer, view } = panel();
    viewer.open(ofSteps());
    await flushPromises();
    session.set(s => ({ ...s, agents: { ...s.agents, main: { ...s.agents.main!, chats: {} } } }));
    await nextTick();
    expect(viewer.target.value).toBeNull();
    view.unmount();
  });
});

describe('a file as text', () => {
  it('is known by its name or type, bounded, and never bytes', () => {
    expect([['a.ts', null], ['a.log', null], ['x', 'application/json'], ['x', 'text/plain; charset=utf-8']].every(([n, m]) => isTextFile(n!, m!))).toBe(true);
    expect([['a.pdf', 'application/pdf'], ['a.png', 'image/png'], ['a.exe', null]].some(([n, m]) => isTextFile(n!, m!))).toBe(false);
    expect(textOf(new Uint8Array(MAX_TEXT + 1).fill(65))).toBeNull();
    expect(textOf(new Uint8Array([65, 0]))).toBeNull();
    expect(textOf(new Uint8Array([65, 0xff]))).toBe('A\ufffd');
    expect(['video/mp4', 'video/x-matroska', 'text/html', 'image/svg+xml'].map(t => mediaBound(t) > 0)).toEqual([true, false, false, false]);
  });
});
