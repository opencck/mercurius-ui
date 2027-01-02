import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import JobsList from '../../src/jobs/JobsList.vue';
import PanelFrame from '../../src/panes/PanelFrame.vue';
import { decodeJobContexts, decodeJobRuns, decodeJobs, decodeNotice, type JobRow } from '../../src/protocol/index.js';
import { noticeReceived } from '../../src/state/index.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };

afterEach(() => {
  document.body.innerHTML = '';
});

const row = (over: Partial<JobRow> = {}): JobRow => ({
  id: 15, title: 'Отклики', schedule: 'каждые 30 мин', state: 'active', next: '2026-12-21T19:00:00+03:00', zone: 'Europe/Moscow', runs: 4,
  result: 'Отправил 2 отклика.', place: '', check: 'ls new', tokens: null, filter: null, question: null, actions: ['pause', 'run_now', 'cancel'], mode: 'model', onChange: false, day: null, held: null, ...over,
});

// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
describe('the jobs of the app', () => {
  it('reads only what is of its shape', () => {
    expect(decodeJobContexts({ items: [{ id: 'member:5', title: 'Личное' }, { id: '../x', title: 'bad' }, { id: 'project:3', title: 'Отклики' }] })).toEqual([
      { id: 'member:5', title: 'Личное' }, { id: 'project:3', title: 'Отклики' },
    ]);
    const got = decodeJobs({ context: 'project:3', items: [{ ...row(), actions: ['pause', 'rm -rf'] }, { id: 'x' }] })!;
    expect(got.items).toHaveLength(1);
    expect(got.items[0]!.actions).toEqual(['pause']);
    expect(decodeJobs({ context: 'evil', items: [] })).toBeNull();
    expect(decodeNotice('jobs.changed', { job: 15 })).toEqual({ type: 'jobs.changed', job: 15, project: null, ended: false });
    expect(decodeNotice('jobs.changed', { job: 15, project: 3, ended: true })).toEqual({ type: 'jobs.changed', job: 15, project: 3, ended: true });
  });

  it('reads the mode, the day, the waiting results and the actions; a wrong one is a default, not a lost row', () => {
    const told = { mode: 'report', onChange: true, day: { runs: 5, model: 2, tokens: 900, share: 12 }, held: { count: 3, reason: 'quiet' } };
    expect(decodeJobs({ context: 'global', items: [{ ...row(), ...told }] })!.items[0]).toMatchObject(told);
    expect(decodeJobs({ context: 'global', items: [{ ...row(), mode: 'x', onChange: 1, day: 'x', held: { count: 1, reason: '<b>' } }] })!.items[0])
      .toMatchObject({ mode: 'model', onChange: false, day: null, held: { count: 1, reason: null } });
    const run = { number: 1, at: '2026-12-21T09:30:00+03:00', outcome: 'unchanged', tokens: 0, result: 'ok\nactions: a', actions: 'a' };
    expect(decodeJobRuns({ items: [{ ...run, report: 'ok' }] })![0]).toMatchObject({ result: 'ok', actions: 'a' });
    expect(decodeJobRuns({ items: [run] })![0], 'an older agent tells them only at the end of the result').toMatchObject({ result: 'ok\nactions: a', actions: '' });
  });

  it('shows a job without a model, its day and the results that wait', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.jobs.mockResolvedValue({ context: 'global', items: [
      row({ mode: 'report', onChange: true, day: { runs: 5, model: 0, tokens: 0, share: null }, held: { count: 2, reason: 'cap' } }), row({ id: 16, day: { runs: 1, model: 1, tokens: 50, share: 3 } }), row({ id: 17 }),
    ] });
    const w = mount(JobsList, { props: { session, context: 'global' }, global, attachTo: document.body });
    await flushPromises();
    const at = (id: number, of: string) => w.find(`[data-job="${String(id)}"] [${of}]`);
    expect([at(15, 'data-job-mode').text(), at(15, 'data-job-on-change').text()]).toEqual(['no model', 'only on change']);
    expect(at(15, 'data-job-day').text()).toBe('in 24 h: 5 runs, 0 with a model, 0 tokens');
    expect(at(15, 'data-job-held').text()).toBe('results waiting: 2 — daily limit of messages');
    expect(at(16, 'data-job-day').text()).toContain('3% of the agent');
    expect([at(17, 'data-job-mode'), at(17, 'data-job-day'), at(17, 'data-job-held')].map(x => x.exists())).toEqual([false, false, false]);
  });

  it('shows the jobs with their state and acts by the rights the server gave', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.jobs.mockResolvedValue({ context: 'project:3', items: [row(), row({ id: 16, title: 'Вход', state: 'waiting', question: { id: 4, text: 'Код из SMS?', until: null }, actions: ['unask', 'cancel'] })] });
    const w = mount(JobsList, { props: { session, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-job="15"] [data-job-state]').attributes('data-job-state')).toBe('active');
    expect(w.get('[data-job="16"] [data-job-question]').text()).toContain('Код из SMS?');

    await w.get('[data-job="15"] [data-job-act="pause"]').trigger('click');
    await flushPromises();
    expect(session.calls.jobAct).toHaveBeenCalledWith(15, 'pause');

    await w.get('[data-job="16"] [data-job-act="cancel"]').trigger('click');
    await flushPromises();
    expect(session.calls.jobAct, 'a cancel asks first').toHaveBeenCalledTimes(1);
    await w.get('[data-job="16"] [data-job-act="cancel"]').trigger('click');
    await flushPromises();
    expect(session.calls.jobAct).toHaveBeenLastCalledWith(16, 'cancel');
  });

  it('reads itself again when a job changes', async () => {
    const session = fakeSession({ chats: [] });
    const w = mount(JobsList, { props: { session, context: 'member:1', switchable: true }, global, attachTo: document.body });
    await flushPromises();
    const before = session.calls.jobs.mock.calls.length;
    const id = session.state.value.current!;
    session.state.value = noticeReceived(session.state.value, id, { type: 'jobs.changed', job: 15, project: null, ended: false });
    await flushPromises();
    expect(session.calls.jobs.mock.calls.length).toBe(before + 1);
    expect(session.calls.jobContexts).toHaveBeenCalled();
    expect(w.find('[data-jobs-empty]').exists()).toBe(true);
  });

  it('chooses the context of a panel by its name too: the mark alone is too small a target', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.jobContexts.mockResolvedValue([{ id: 'member:5', title: 'Личное' }, { id: 'project:3', title: 'Отклики' }]);
    const w = mount(PanelFrame, { props: { session, kind: 'files', context: 'member:5', title: 'Файлы' }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-context-select="files"]').text()).toBe('Файлы');
    await w.get('[data-panel-title]').trigger('click');
    await flushPromises();
    document.body.querySelector<HTMLElement>('[data-context-item="project:3"]')!.click();
    await flushPromises();
    expect(w.emitted('context')?.[0]).toEqual(['project:3']);
  });

  it('chooses the context with the button of the console: the own context by its mark alone', async () => {
    const session = fakeSession({ chats: [] });
    session.calls.jobContexts.mockResolvedValue([{ id: 'member:5', title: 'Личное' }, { id: 'global', title: 'Общее' }, { id: 'project:3', title: 'Отклики' }]);
    const w = mount(JobsList, { props: { session, context: 'member:5', switchable: true }, global, attachTo: document.body });
    await flushPromises();
    expect(w.get('[data-context-select="jobs"]').text(), 'the own context is the expected one').toBe('');
    await w.get('[data-context-select="jobs"]').trigger('click');
    await flushPromises();
    document.body.querySelector<HTMLElement>('[data-context-item="project:3"]')!.click();
    await flushPromises();
    expect(w.emitted('context')?.[0]).toEqual(['project:3']);
    await w.setProps({ context: 'project:3' });
    await flushPromises();
    expect(w.get('[data-context-select="jobs"]').text()).toBe('Отклики');
  });

  // spec: brief/scheduler.md#журнал-запусков-заданий (main repository)
  it('opens the runs of a job from its log, where the server keeps one', async () => {
    const session = fakeSession({ chats: [], features: ['jobs', 'jobs.runs'] });
    session.calls.jobs.mockResolvedValue({ context: 'member:5', items: [row()] });
    session.calls.jobRuns.mockResolvedValue([
      { number: 4, at: '2026-12-21T09:30:00+03:00', outcome: 'done', tokens: 1200, result: 'Отправил 2 отклика.', actions: 'http_request ×2' },
      { number: 3, at: '2026-12-21T09:00:00+03:00', outcome: 'skipped', tokens: 0, result: '', actions: '' },
    ]);
    const w = mount(JobsList, { props: { session, context: 'member:5' }, global, attachTo: document.body });
    await flushPromises();
    await w.get('[data-job-runs-toggle="15"]').trigger('click');
    await flushPromises();
    expect(session.calls.jobRuns).toHaveBeenCalledWith(15);
    expect(w.findAll('[data-job-run]')).toHaveLength(2);
    expect(w.get('[data-job-run="3"] [data-job-run-outcome]').attributes('data-job-run-outcome')).toBe('skipped');
    expect(w.get('[data-job-run="4"]').text()).toContain('Отправил 2 отклика.');
    expect(w.get('[data-job-run="4"] [data-job-run-actions]').text()).toBe('actions: http_request ×2');
    expect(w.find('[data-job-run="3"] [data-job-run-actions]').exists()).toBe(false);
    const without = mount(JobsList, { props: { session: fakeSession({ chats: [] }), context: 'member:5' }, global });
    await flushPromises();
    expect(without.find('[data-job-runs-toggle]').exists(), 'an older server keeps no log').toBe(false);
  });
});
