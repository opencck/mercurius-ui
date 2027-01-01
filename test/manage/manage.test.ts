import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, describe, expect, it } from 'vitest';
import ManageScreen from '../../src/manage/ManageScreen.vue';
import RowMenu from '../../src/kit/RowMenu.vue';
import { useLang } from '../../src/i18n.js';
import { commandOf, decodeAction, decodeManageMcp, decodeManageProject, decodeManageSkills, decodeSections, mayCarrySecret, settingsView } from '../../src/protocol/index.js';
import { createDrafts } from '../../src/app/drafts.js';
import { createInputHistory } from '../../src/app/history.js';
import { memoryStorage } from '../../src/settings/index.js';
import { pageReceived } from '../../src/state/index.js';
import { fakeSession, message } from '../chat/fake-session.js';
import { sampleSettings } from '../../stories/manage-sample.js';

const global = { plugins: [ui] };
const words = (k: string) => k;

afterEach(() => {
  useLang('en');
  document.body.innerHTML = '';
});

describe('the reads of management', () => {
  it('keeps only commands, and an input only where the command takes it', () => {
    expect(decodeAction({ id: 'a', label: 'On', command: '/skill x on' })).toMatchObject({ command: '/skill x on', input: null, danger: false });
    expect(decodeAction({ id: 'a', label: 'Hi', command: 'hello agent' })).toBeNull();
    expect(decodeAction({ id: 'a', label: 'Goal', command: '/project goal', input: { label: 'Goal', kind: 'text' } })).toBeNull();
    expect(decodeAction({ id: 'a', label: 'Key', command: '/secret K {value}', input: { label: 'Key', kind: 'html' } })).toBeNull();
  });

  it('puts what was typed into the command on one line', () => {
    const a = decodeAction({ id: 'g', label: 'Goal', command: '/project goal {value}', input: { label: 'Goal', kind: 'text' } })!;
    expect(commandOf(a, '  ship\nit  ')).toBe('/project goal ship it');
  });

  it('brings every read to blocks of rows', () => {
    const project = decodeManageProject({ name: 'Site', goal: 'Ship', members: [{ name: 'Ann', access: 'own' }], policy: [], places: [], jobs: [{ title: 'Report', schedule: '0 9 * * *', state: 'active' }] }, words)!;
    expect(project.blocks.at(-1)!.rows[0]!.state).toBe('on');
    expect(project.blocks.map(b => b.title)).toEqual(['manage.project', 'manage.members', 'manage.jobs']);
    // spec: brief/channels.md#зеркало-места (main repository) — a place says whether it is in the mirror of the project
    const places = decodeManageProject({ name: 'Site', places: [{ title: '-100 / 5', kind: 'telegram', mirror: true, actions: [{ id: 'mirror_off', label: 'Off', command: '/mirror off telegram:-100#5' }] }, { title: 'ws:c53', kind: 'ws', mirror: false }] }, words)!;
    expect(places.blocks.find(b => b.title === 'manage.places')!.rows.map(r => [r.detail, r.state, r.actions.map(a => a.command)])).toEqual([
      ['telegram · manage.mirror', 'on', ['/mirror off telegram:-100#5']],
      ['ws · manage.mirror', 'off', []],
    ]);
    const skills = decodeManageSkills({ items: [{ name: 'pdf', about: 'PDF', source: 'builtin', enabled: false }] }, words)!;
    expect(skills.blocks[0]!.rows[0]).toMatchObject({ title: 'pdf', detail: 'PDF · manage.source.builtin', state: 'off' });
    const mcp = decodeManageMcp({ items: [{ name: 'gh', state: 'failed', error: 'exit 1', tools: ['a'], secrets: ['TOKEN'] }], available: [] }, words)!;
    expect(mcp.blocks).toHaveLength(1);
    expect(mcp.blocks[0]!.rows[0]!.detail).toBe('exit 1 · manage.tools: a · manage.secrets: TOKEN');
    expect(decodeSections(['keys', 'skills', 'evil'])).toEqual(['skills', 'keys']);
  });

  // spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — откуда MCP
  it('shows the MCP connections by the place each comes from, the nearest first', () => {
    const mcp = decodeManageMcp({ items: [
      { name: 'ssh', state: 'running', source: 'project' },
      { name: 'notes-m28', state: 'running', source: 'machine_project', about: 'desk · machine #28' },
      { name: 'odd', state: 'running', source: 'elsewhere' },
    ], available: [{ name: 'mail', about: '' }] }, words)!;
    expect(mcp.blocks.map(b => [b.title, b.rows.map(r => r.title)])).toEqual([
      ['manage.mcpPlace.machine_project', ['notes-m28']],
      ['manage.mcpPlace.project', ['ssh']],
      ['manage.mcpPlace.other', ['odd']],
      ['manage.available', ['mail']],
    ]);
    expect(decodeManageMcp({ items: [], available: [] }, words)!.blocks.map(b => [b.title, b.rows.length])).toEqual([['manage.connected', 0]]);
  });

  it('shows a secret setting as set, and changes it with a hidden input', () => {
    const view = settingsView(sampleSettings, words);
    const key = view.blocks.find(b => b.title === 'keys')!.rows[0]!;
    expect(key.detail).toContain('manage.secretSet: set');
    expect(key.actions[0]).toMatchObject({ command: '/set OPENROUTER_API_KEY {value}', input: { kind: 'secret' } });
  });
});

describe('the management screen', () => {
  it('opens the sections of the agent the server named', async () => {
    const session = fakeSession({ chats: [], manage: ['skills', 'members'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global });
    await flushPromises();
    expect(view.findAll('[data-manage-place]').map(b => b.attributes('data-manage-place'))).toEqual(['a.skills', 'a.members', 'd.hotkeys']);
    expect(session.calls.manage).toHaveBeenCalledWith({ kind: 'skills', project: null });
    expect(view.text()).toContain('deploy');
  });

  // spec: brief/client-app.md#раздел-модели (main repository)
  it('shows the models in tabs when the server gives them as data, and the spend as a section of its own', async () => {
    const session = fakeSession({ chats: [], manage: ['models', 'spend'], features: ['manage', 'manage.models'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global });
    await flushPromises();
    expect(view.findAll('[data-manage-place]').map(b => b.text())).toEqual(['Models', 'Spending', 'Hotkeys']);
    expect(view.find('[data-models-board]').exists()).toBe(true);
    expect(session.calls.manage).not.toHaveBeenCalled();
    await view.get('[data-manage-place="a.spend"]').trigger('click');
    await flushPromises();
    expect(view.find('[data-models-board]').exists()).toBe(false);
    expect(session.calls.manage).toHaveBeenCalledWith({ kind: 'agent', section: 'spend' });
  });

  it('shows no section of the agent to a member without the right', async () => {
    const session = fakeSession({ chats: [], manage: [] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global });
    await flushPromises();
    expect(view.findAll('[data-manage-place]').map(b => b.attributes('data-manage-place')), 'only what is of the device').toEqual(['d.hotkeys']);
    expect(session.calls.manage).not.toHaveBeenCalled();
  });

  it('shows the refusal of the server in place of the section', async () => {
    const session = fakeSession({ chats: [], manage: ['keys'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global });
    await flushPromises();
    expect(view.get('[data-manage-error]').text()).toBe('Only the owner of the agent may do this.');
  });

  it('sends the command to the own chat, empties a secret and shows the answer of the agent', async () => {
    const session = fakeSession({ chats: [], manage: ['settings'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global, attachTo: document.body });
    await flushPromises();
    const keyRow = view.findAll('[data-manage-row]').find(r => r.text().includes('OPENROUTER_API_KEY'))!;
    await keyRow.get('[data-manage-action="set"]').trigger('click');
    const input = keyRow.get('input');
    expect(input.attributes('type')).toBe('password');
    await input.setValue('sk-test');
    await keyRow.get('form').trigger('submit');
    expect(session.calls.send).toHaveBeenCalledWith('ws:p5', '/set OPENROUTER_API_KEY sk-test');
    expect(view.find('[data-manage-row] input').exists()).toBe(false);
    expect(view.get('[data-manage-answer]').text()).toContain('Sent; waiting for the agent');
    session.set(s => pageReceived(s, 'main', 'ws:p5', { items: [message('m9', { text: 'Saved.', buttons: [[{ text: 'Undo', data: 'u' }]] })], next: null }, false));
    await flushPromises();
    expect(view.get('[data-manage-answer]').text()).toContain('Saved.');
    await view.get('[data-manage-card-button]').trigger('click');
    expect(session.calls.press).toHaveBeenCalledWith('ws:p5', 'm9', 'u');
    view.unmount();
  });

  // spec: brief/client-app.md#просмотр-скилла (main repository)
  it('opens a skill at the side of the section, and by the command where the server cannot', async () => {
    const show = (features: string[]) => {
      const session = fakeSession({ chats: [], manage: ['skills'], features });
      session.calls.manage.mockResolvedValue(decodeManageSkills({ items: [{ name: 'pdf', source: 'agent', enabled: true, actions: [{ id: 'skill_show', label: 'Show', command: '/skill pdf' }] }] }, words)!);
      return { session, view: mount(ManageScreen, { props: { session, openLink: () => undefined }, global, attachTo: document.body }) };
    };
    const now = show(['manage', 'manage.skill']);
    await flushPromises();
    await now.view.get('[data-manage-action="skill_show"]').trigger('click');
    await flushPromises();
    expect(now.session.calls.skill).toHaveBeenCalledWith(null, 'pdf', null);
    expect(now.view.get('[data-viewer] [data-skill-text]').text()).toContain('Run it.');
    expect(now.session.calls.send).not.toHaveBeenCalled();
    expect(now.view.find('[data-manage-answer]').exists()).toBe(false);
    now.view.unmount();

    const old = show(['manage']);
    await flushPromises();
    await old.view.get('[data-manage-action="skill_show"]').trigger('click');
    expect(old.session.calls.send).toHaveBeenCalledWith('ws:p5', '/skill pdf');
    old.view.unmount();
  });

  // spec: brief/skills-mcp.md#включение-и-выключение-скилла (main repository)
  it('switches a skill at once, without a message in the chat, and back when the server refuses', async () => {
    const session = fakeSession({ chats: [], manage: ['skills'], features: ['manage', 'manage.skill', 'manage.skill.turn'] });
    const read = () => decodeManageSkills({ items: [{ name: 'pdf', source: 'agent', enabled: true, actions: [{ id: 'skill_show', label: 'Show', command: '/skill pdf' }, { id: 'skill_off', label: 'Off', command: '/skill pdf off' }] }] }, words)!;
    session.calls.manage.mockImplementation(() => Promise.resolve(read()));
    let answer: (why: string | null) => void = () => undefined;
    session.calls.turnSkill.mockImplementation(() => new Promise<string | null>((done) => { answer = done; }));
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global, attachTo: document.body });
    await flushPromises();
    expect(view.find('[data-manage-action="skill_show"]').exists(), 'the skill opens beside its switch').toBe(true);
    const knob = () => view.get('[role="switch"]').attributes('aria-checked');
    expect(knob()).toBe('true');
    await view.get('[role="switch"]').trigger('click');
    expect(knob(), 'before the server answers').toBe('false');
    expect(session.calls.turnSkill).toHaveBeenCalledWith(null, 'pdf', false);
    expect(session.calls.send).not.toHaveBeenCalled();
    answer('Not yours.');
    await flushPromises();
    expect(knob()).toBe('true');
    expect(view.get('[data-manage-refused]').text()).toBe('Not yours.');
    view.unmount();
  });

  it('switches the skills of other places in a project only where the server does it for the project alone', () => {
    const item = (here: boolean) => ({ name: 'pdf', source: 'builtin', enabled: true, here, actions: [{ id: 'skill_show', label: 'Show', command: '/skill pdf' }, { id: 'skill_off', label: 'Off', command: '/skill pdf off' }] });
    const ids = (here: boolean) => decodeManageSkills({ items: [item(here)] }, words, true)!.blocks[0]!.rows[0]!.actions.map(a => a.id);
    expect(ids(true)).toEqual(['skill_show', 'skill_off']);
    expect(ids(false)).toEqual(['skill_show']);
  });

  it('asks before a dangerous action', async () => {
    const session = fakeSession({ chats: [], manage: ['mcp'] });
    const view = mount(ManageScreen, { props: { session, openLink: () => undefined }, global, attachTo: document.body });
    await flushPromises();
    // a dangerous action waits behind «⋯»
    const menu = view.findAllComponents(RowMenu).find(m => (m.props('actions') as { id: string }[]).some(a => a.id === 'off'))!;
    menu.vm.$emit('act', 'off');
    await flushPromises();
    expect(session.calls.send).not.toHaveBeenCalled();
    document.body.querySelector<HTMLElement>('[data-confirm-ok]')!.click();
    await flushPromises();
    expect(session.calls.send).toHaveBeenCalledWith('ws:p5', '/mcp off github');
    view.unmount();
  });
});


describe('what a secret leaves behind', () => {
  it('fills the input as typed and on one line', () => {
    const a = decodeAction({ id: 's', label: 'Secret', command: '/secret {value}', input: { label: 'Value', kind: 'secret' } })!;
    expect(commandOf(a, 'db pa$$w0rd$&')).toBe('/secret db pa$$w0rd$&');
    expect(commandOf(a, 'db abc\u2028/restart\u0085x')).toBe('/secret db abc /restart x');
  });

  it('keeps a command carrying a secret neither in drafts nor in the history', () => {
    const storage = memoryStorage();
    const drafts = createDrafts(storage);
    const history = createInputHistory(storage);
    drafts.set('c', '/secret db s3cr3t');
    history.add('c', '/SET@bot OPENROUTER_API_KEY sk');
    history.add('c', 'uptime');
    expect(drafts.get('c')).toBe('');
    expect(history.of('c')).toEqual(['uptime']);
    expect(mayCarrySecret('hello')).toBe(false);
    expect(mayCarrySecret('/gemini AQ.key-of-google-ai-studio')).toBe(true);
  });
});

// spec: brief/models.md#списки-категорий-в-клиентском-приложении (main repository)
describe('a model added to the list of a category', () => {
  it('keeps the category of an input of a model and refuses another kind', () => {
    expect(decodeAction({ id: 'models_add', label: 'Add', command: '/models add vision {value}', input: { label: 'Model', kind: 'model', placeholder: 'p:m', category: 'vision' } })?.input)
      .toEqual({ label: 'Model', kind: 'model', placeholder: 'p:m', category: 'vision' });
    expect(decodeAction({ id: 'models_add', label: 'Add', command: '/models add x {value}', input: { label: 'Model', kind: 'model', placeholder: '', category: 'Bad Name' } })?.input)
      .toEqual({ label: 'Model', kind: 'model', placeholder: '' });
  });

  it('offers the models of the catalog and sends the one picked as the command', async () => {
    const ManageSection = (await import('../../src/manage/ManageSection.vue')).default;
    const asked: [string, string][] = [];
    const view = {
      title: 'Models', actions: [], blocks: [{
        title: 'Reading images — MEDIA_VISION_MODELS', rows: [],
        actions: [decodeAction({ id: 'models_add', label: 'Add', command: '/models add vision {value}', input: { label: 'Model', kind: 'model', placeholder: '', category: 'vision' } })!],
      }],
    };
    const w = mount(ManageSection, {
      props: { view, disabled: false, catalog: (c: string, q: string) => { asked.push([c, q]); return Promise.resolve([{ id: 'openrouter:acme/eye', detail: '32K' }]); } },
      global,
    });
    await w.get('[data-manage-action="models_add"]').trigger('click');
    await new Promise(r => setTimeout(r, 300));
    await flushPromises();
    expect(asked).toEqual([['vision', '']]);
    await w.get('[data-manage-model-item="openrouter:acme/eye"]').trigger('click');
    expect(w.emitted('run')).toEqual([['/models add vision openrouter:acme/eye']]);
  });
});
