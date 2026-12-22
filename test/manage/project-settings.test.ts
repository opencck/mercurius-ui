import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlace } from '../../src/app/place.js';
import InlineEdit from '../../src/kit/InlineEdit.vue';
import MultiPick from '../../src/kit/MultiPick.vue';
import PickButton from '../../src/kit/PickButton.vue';
import ManageScreen from '../../src/manage/ManageScreen.vue';
import ProjectSettings from '../../src/manage/ProjectSettings.vue';
import { decodeManageSkills, decodeProjectPage } from '../../src/protocol/index.js';
import { memoryStorage } from '../../src/settings/index.js';
import { samplePage } from '../../stories/manage-sample.js';
import { fakeSession } from '../chat/fake-session.js';

const global = { plugins: [ui] };
const words = (k: string) => k;

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
describe('the library of the client', () => {
  it('chooses a value with a search, the default first', async () => {
    const w = mount(PickButton, { props: { name: 'zone', items: [{ id: 'UTC', label: 'UTC' }], value: '', placeholder: 'Find', auto: 'As the agent' }, global, attachTo: document.body });
    expect(w.get('[data-zone-button]').text()).toContain('As the agent');
    await w.get('[data-zone-button]').trigger('click');
    await flushPromises();
    (document.querySelector('[data-zone-item="UTC"]') as HTMLElement).click();
    expect(w.emitted('choose')?.[0]).toEqual(['UTC']);
  });

  it('changes a value in place: Enter saves, the same value saves nothing', async () => {
    const w = mount(InlineEdit, { props: { name: 'n', value: 'Site', saveLabel: 'Save', cancelLabel: 'Cancel', editLabel: 'Change' }, global });
    await w.get('[data-n-value]').trigger('click');
    await w.get('[data-n-field]').setValue('Site');
    await w.get('[data-n-field]').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('save')).toBeUndefined();
    expect(w.find('[data-n-field]').exists(), 'the same value closes the field').toBe(false);
    await w.get('[data-n-value]').trigger('click');
    await w.get('[data-n-field]').setValue('  Shop  site ');
    await w.get('[data-n-field]').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('save')?.[0]).toEqual(['Shop site']);
    const number = mount(InlineEdit, { props: { name: 'm', kind: 'number', value: '5', saveLabel: 'S', cancelLabel: 'C', editLabel: 'E' }, global });
    await number.get('[data-m-value]').trigger('click');
    await number.get('[data-m-field]').setValue('12abc');
    await number.get('[data-m-field]').trigger('keydown', { key: 'Enter' });
    expect(number.emitted('save'), 'a number takes digits only').toBeUndefined();
  });

  it('adds and removes chips, leaving out what is chosen', async () => {
    const w = mount(MultiPick, { props: { name: 'tools', chosen: ['git'], items: [{ id: 'git', label: 'git' }, { id: 'web', label: 'web' }], placeholder: 'Find', addLabel: 'Add', removeLabel: 'Remove {value}' }, global, attachTo: document.body });
    await w.get('[data-tools-remove="git"]').trigger('click');
    expect(w.emitted('remove')?.[0]).toEqual(['git']);
    await w.get('[data-tools-add]').trigger('click');
    await flushPromises();
    expect([...document.querySelectorAll('[data-tools-item]')].map(e => e.getAttribute('data-tools-item'))).toEqual(['web']);
  });
});

// spec: brief/client-app.md#параметры-проекта-в-управлении (main repository)
describe('the settings of a project', () => {
  it('reads the page and leaves out what is not of its shape', () => {
    const page = decodeProjectPage({ project: 3, name: 'Site', status: 'active', level: 'Owner', edit: ['rename', 7], members: [{ id: 1, name: 'Ann', access: 'own' }, { name: 'x' }], places: [{ id: 'ws:ws:c9', kind: 'ws', title: 'Design', mirror: false, mirrorCommand: 'ws:ws:c9\n/set X 1' }] })!;
    expect(page.edit).toEqual(['rename']);
    expect(page.members).toEqual([{ id: 1, name: 'Ann', access: 'own' }]);
    expect(page.places[0]!.mirrorCommand, 'a command a name could change is not made').toBeNull();
    expect(decodeProjectPage({ name: 'x' })).toBeNull();
  });

  it('changes each parameter in place by project.edit and shows a refusal under it', async () => {
    const session = fakeSession({ chats: [] });
    const w = mount(ProjectSettings, { props: { session, page: samplePage, disabled: false }, global, attachTo: document.body });
    await w.get('[data-project-name-value]').trigger('click');
    await w.get('[data-project-name-field]').setValue('Shop');
    await w.get('[data-project-name-field]').trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(session.calls.projectEdit).toHaveBeenCalledWith(3, 'rename', { name: 'Shop' });
    expect(w.emitted('changed')).toHaveLength(1);

    session.calls.projectEdit.mockResolvedValueOnce({ ok: false, text: 'Above the owner' });
    await w.get('[data-limit-max_turns-value]').trigger('click');
    await w.get('[data-limit-max_turns-field]').setValue('9000');
    await w.get('[data-limit-max_turns-field]').trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(session.calls.projectEdit).toHaveBeenLastCalledWith(3, 'set_limit', { limit: 'max_turns', value: 9000 });
    expect(w.text()).toContain('Above the owner');

    await w.get('[data-project-tools-remove="web_search"]').trigger('click');
    await flushPromises();
    expect(session.calls.projectEdit).toHaveBeenLastCalledWith(3, 'revoke_tool', { tool: 'web_search' });
    await w.get('[data-project-place="ws:ws:c9"] [data-project-place-mirror]').trigger('click');
    expect(w.emitted('run')?.[0]).toEqual(['/mirror on ws:ws:c9']);
  });

  it('reads big limits in groups with their size and folds a long list of tools', () => {
    const page = { ...samplePage, limits: [{ key: 'sandbox.disk_bytes', label: 'Disk', value: '5368709120' }, { key: 'run_timeout', label: 'Run', value: '28800' }],
      tools: { granted: Array.from({ length: 40 }, (_, i) => 'tool' + i), available: [] } };
    const w = mount(ProjectSettings, { props: { session: fakeSession({ chats: [] }), page, disabled: false }, global });
    expect(w.get('[data-limit-sandbox\\.disk_bytes-value]').text()).toContain('(5 GB)');
    expect(w.get('[data-limit-run_timeout-value]').text()).toContain('(8');
    expect(w.findAll('[data-project-tools-chip]')).toHaveLength(24);
    expect(w.get('[data-project-tools-more]').text()).toContain('16');
  });

  it('shows what the level does not allow and does not change it', () => {
    const session = fakeSession({ chats: [] });
    const w = mount(ProjectSettings, { props: { session, page: { ...samplePage, level: 'Write', edit: ['rename', 'brief'] }, disabled: false }, global });
    expect(w.get('[data-project-goal-value]').attributes('disabled')).toBeDefined();
    expect(w.find('[data-project-member-add]').exists()).toBe(false);
  });
});

// spec: brief/client-app.md#разделы-управления (main repository)
describe('the management screen', () => {
  it('opens on the project of the chat and the console, and tells it to them when changed', async () => {
    const storage = memoryStorage();
    const place = createPlace(storage);
    place.set({ shown: null, project: 3 });
    const session = fakeSession({ chats: [], projects: [{ id: 3, name: 'Site', goal: '', status: 'active', access: 'own' }, { id: 4, name: 'Shop', goal: '', status: 'active', access: 'own' }], manage: ['members'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined, placeStore: place }, global, attachTo: document.body });
    await flushPromises();
    expect(view.findAll('[data-manage-place]').map(b => b.attributes('data-manage-place'))).toEqual(['p.project', 'p.skills', 'p.mcp', 'a.members']);
    expect(session.calls.projectPage).toHaveBeenCalledWith(3);
    expect(view.find('[data-project-settings]').exists()).toBe(true);
    view.findAllComponents(PickButton).find(p => (p.props() as { name?: string }).name === 'manage-project-wide')!.vm.$emit('choose', '4');
    await flushPromises();
    expect(place.get()).toEqual({ shown: { kind: 'project', id: 4 }, project: 4 });
    expect(session.calls.projectPage).toHaveBeenLastCalledWith(4);
    view.unmount();
  });

  it('shows the skills of a project by place, from the nearest, with what a nearer one hides', () => {
    const v = decodeManageSkills({ items: [
      { name: 'notes', source: 'global', enabled: true },
      { name: 'build', source: 'machine_project', about: 'Build', where: 'project on a machine «desk»', shadows: ['machine «desk»', 'project «Game»'], enabled: true },
      { name: 'lint', source: 'machine', enabled: true },
      { name: 'style', source: 'member', enabled: true },
      { name: 'own', source: 'project', enabled: true },
      { name: 'pdf', source: 'builtin', enabled: true },
    ] }, words, true)!;
    expect(v.blocks.map(b => [b.title, b.rows.map(r => r.title)])).toEqual([
      ['manage.place.machine_project', ['build']],
      ['manage.place.project', ['own']],
      ['manage.place.machine', ['lint']],
      ['manage.place.member', ['style']],
      ['manage.place.global', ['notes']],
      ['manage.place.builtin', ['pdf']],
    ]);
    expect(v.blocks[0]!.rows[0]!.detail).toBe('Build · manage.shadows: machine «desk», project «Game»');
  });

  it('keeps the skills of the agent in a project to see, not to change', () => {
    const v = decodeManageSkills({ items: [
      { name: 'own', source: 'project', enabled: true, actions: [{ id: 'skill_off', label: 'Off', command: '/skill own off' }] },
      { name: 'pdf', source: 'builtin', enabled: true, actions: [{ id: 'skill_show', label: 'Show', command: '/skill pdf' }, { id: 'skill_off', label: 'Off', command: '/skill pdf off' }] },
    ] }, words, true)!;
    expect(v.blocks.map(b => b.rows.map(r => [r.title, r.actions.map(a => a.id)]))).toEqual([[['own', ['skill_off']]], [['pdf', ['skill_show']]]]);
  });
});
