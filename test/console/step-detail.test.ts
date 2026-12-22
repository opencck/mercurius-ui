import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ConsoleSteps from '../../src/console/ConsoleSteps.vue';
import { spentOf, stepRows, summaryOf } from '../../src/console/steps.js';
import { decodeEvent, decodeMessage, decodeStepDetail, type StepDetail, type StepInfo } from '../../src/protocol/index.js';
import { emptyConversation, eventApplied, type Step } from '../../src/state/index.js';

const info = (over: Partial<StepInfo> = {}): StepInfo => ({
  tool: 'read_file', kind: 'read', target: 'a.txt', note: '', reason: '', group: 'read', fold: true, approved: false, detail: null, ...over,
});
const step = (id: string, over: Partial<StepInfo> = {}, state: Step['state'] = 'done'): Step => ({ id, title: 'x', state, info: info(over) });

// spec: brief/client-app.md#подробности-шага (main repository)
describe('a step as the server tells it', () => {
  const wire = { type: 'stream.step', stream: 's', step: 'c1', title: 'Write', state: 'done' };
  const told = { tool: 'write_file', kind: 'edit', target: 'a.ts', note: '+1 −2', reason: '', group: 'edit', fold: false, approved: true, detail: 7 };
  const event = (payload: object) => decodeEvent({ chat: 'ws:p1', seq: 1, type: 'stream.step', payload: { ...wire, ...payload } });

  it('keeps what the step is, and takes one that has only a title', () => {
    expect(event(told)).toMatchObject({ type: 'stream.step', title: 'Write', info: told });
    expect(event({})).not.toHaveProperty('info');
    expect(event({ ...told, detail: 'x', target: 5 })).toMatchObject({ info: { detail: null, target: '' } });
  });

  it('comes with the answer of the history; a broken one is left out', () => {
    const message = decodeMessage({ id: 'm1', author: 'bot', text: 'Done', steps: [{ step: 's7', state: 'failed', ...told }, { step: 's8' }, 5] });
    expect(message?.steps).toEqual([{ id: 's7', title: 'write_file(a.ts)', state: 'failed', info: told }]);
    expect(decodeMessage({ id: 'm1', author: 'bot', text: 'Done' })).not.toHaveProperty('steps');
  });

  it('gives the details as text within bounds', () => {
    const file = { path: 'a.ts', new: false, added: 1, removed: 1, lines: [{ k: 'remove', t: 'a', o: 3 }, { k: 'add', t: '<b>', n: 3 }, { k: 'evil', t: 'x' }, { k: 'add', t: 5 }], more: 2 };
    expect(decodeStepDetail({ files: [file, { path: 5 }], command: null, exit: null, output: ['x', 5], total: 1 })).toEqual({
      files: [{ path: 'a.ts', isNew: false, added: 1, removed: 1, lines: [{ kind: 'remove', text: 'a', oldNo: 3 }, { kind: 'add', text: '<b>', newNo: 3 }], more: 2 }],
      command: null, exit: null, output: ['x'], total: 1,
    });
    expect(decodeStepDetail({ files: 'x', output: [] })).toBeNull();
  });

  it('counts the time of a turn from its beginning, never from the future', () => {
    const at = (since?: string) => eventApplied(emptyConversation('c'), { chat: 'c', seq: 1, type: 'status', status: 'working', ...(since === undefined ? {} : { since }) });
    expect(at('2026-12-16T10:00:00Z').since).toBe(Date.parse('2026-12-16T10:00:00Z'));
    expect(at('2999-01-01T00:00:00Z').since).toBeLessThanOrEqual(Date.now());
    expect(at().since).toBeNull();
    expect([spentOf(42_900), spentOf(185_000)]).toEqual(['42s', '3m 05s']);
  });
});

// spec: brief/client-app.md#шаги-в-консоли (main repository)
describe('what folds', () => {
  it('is what the server says may; the line counts by what was done', () => {
    const steps = [step('1'), step('2'), step('3', { kind: 'search', group: 'search' }), step('4', { kind: 'edit', fold: false }), step('5', { kind: 'command', group: 'command' }), step('6', { kind: 'other', group: 'mcp:ssh' })];
    expect(stepRows(steps, false).map(r => (r.kind === 'fold' ? r.steps.length : 1))).toEqual([3, 1, 2]);
    expect(summaryOf(steps.slice(0, 3))).toBe('Read 2 · searched 1');
    expect(summaryOf(steps.slice(4))).toBe('Commands 1 · ssh 1');
    expect(summaryOf([{ id: '1', title: 'x', state: 'done' }, step('2')])).toBe('2 steps done');
    // the chat view counts every step of a turn, the ones the console never folds too
    expect(summaryOf(['edit', 'edit', 'send', 'delegate', 'newer'].map((group, i) => step(String(i), { group })))).toBe('Edited 2 · sent 1 · delegated 1 · calls 1');
  });
});

describe('a step in the console', () => {
  const detail = (over: Partial<StepDetail> = {}): StepDetail => ({ files: [], command: null, exit: null, output: [], total: 0, ...over });
  const show = (s: Step, got: StepDetail | null) => {
    const detailOf = vi.fn(() => Promise.resolve(got));
    return { detailOf, view: mount(ConsoleSteps, { props: { steps: [s], opened: new Set<string>(), detailOf } }) };
  };

  it('draws the changed lines under its outcome', async () => {
    const lines = [{ kind: 'remove' as const, text: 'old', oldNo: 3 }, { kind: 'add' as const, text: '<b>new</b>', newNo: 3 }];
    const { view, detailOf } = show(step('1', { tool: 'write_file', target: 'a.ts', note: '+1 −1', approved: true, fold: false, detail: 7 }),
      detail({ files: [{ path: 'a.ts', isNew: false, added: 1, removed: 1, lines, more: 5 }] }));
    await flushPromises();
    expect(detailOf).toHaveBeenCalledWith(7);
    expect(view.get('[data-console-step]').text()).toBe('●write_file(a.ts)');
    expect(view.get('[data-console-outcome]').text()).toBe('⎿+1 −1 · allowed');
    expect(view.findAll('.m-diff .m-code-line').map(l => l.text())).toEqual(['old', '<b>new</b>']);
    expect(view.find('.m-diff b').exists()).toBe(false);
    expect(view.text()).toContain('… +5 lines');
  });

  it('draws a new file as code and the first lines of an output, and names a file whose content is not told', async () => {
    const lines = Array.from({ length: 30 }, (_, i) => ({ kind: 'add' as const, text: 'l' + String(i), newNo: i + 1 }));
    const json = show(step('2', { detail: 2 }), detail({ files: [], output: ['{"ok":true,', '"items":[1,2]}'], total: 2 }));
    await flushPromises();
    // spec: brief/client-app.md#json-в-ленте (main repository) — an output that is JSON as a whole is a block of it
    expect(json.view.get('[data-code-lang]').attributes('data-code-lang')).toBe('json');
    expect(json.view.findAll('.m-code-line').map(l => l.text())).toEqual(['{', '"ok": true,', '"items": [', '1,', '2', ']', '}']);
    expect(json.view.findAll('[data-console-output]')).toHaveLength(0);
    const cut = show(step('3', { detail: 3 }), detail({ files: [], output: ['{"ok":true}'], total: 40 }));
    await flushPromises();
    expect(cut.view.findAll('[data-console-output]'), 'a part of an output is not judged').toHaveLength(1);

    const { view } = show(step('1', { detail: 1 }), detail({
      files: [{ path: 'new.css', isNew: true, added: 30, removed: 0, lines, more: 0 }, { path: '.env', isNew: false, added: 1, removed: 1, lines: [], more: 0 }],
      output: ['one', 'two'], total: 12,
    }));
    await flushPromises();
    expect(view.findAll('[data-console-change]')).toHaveLength(2);
    expect(view.findAll('.m-code-line')).toHaveLength(10);
    expect(view.get('[data-code-lang]').attributes('data-code-lang')).toBe('css');
    expect(view.findAll('[data-console-change]')[1]!.text()).toBe('.env +1 −1the content is not shown');
    expect(view.findAll('[data-console-output]')).toHaveLength(2);
    expect(view.text()).toContain('… +10 lines');
    // the rest of both opens in the viewer panel: the feed keeps its height
    await view.get('[data-code-whole]').trigger('click');
    await view.get('[data-console-whole]').trigger('click');
    expect(view.emitted('whole')).toEqual([['1'], ['1']]);
    expect(view.findAll('.m-code-line')).toHaveLength(10);
  });

  it('says why a step failed, and nothing when there is no right to see more', async () => {
    const { view } = show(step('1', { reason: 'No room', detail: 3 }, 'failed'), null);
    await flushPromises();
    expect(view.get('[data-console-outcome]').classes()).toContain('m-failed');
    expect(view.get('[data-console-outcome]').text()).toBe('⎿No room');
    expect(view.get('[data-console-detail]').text()).toBe('');
  });
});
