import { flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ExplorerSide from '../../src/files/ExplorerSide.vue';
import FilesPanel from '../../src/files/FilesPanel.vue';
import HistoryPanel from '../../src/files/HistoryPanel.vue';
import { chooseSource, SOURCE_KEY } from '../../src/files/source.js';
import { filePaneOf, isPanel, paneOfFile } from '../../src/panes/panes.js';
import { contextOfSource, decodeSources, type SourceRow } from '../../src/protocol/index.js';
import { fakeSession } from '../chat/fake-session.js';

// spec: brief/client-app.md#источники-файлов (main repository)
const global = { plugins: [ui] };
const FOLDER: SourceRow = { id: 'sandbox:project:3', kind: 'sandbox', online: true };
const MACHINE: SourceRow = { id: 'machine:7:project:3', kind: 'machine', online: true, name: 'desk' };
const GONE: SourceRow = { ...MACHINE, online: false, why: 'offline' };

function session(rows: () => SourceRow[]) {
  const s = fakeSession({});
  const main = s.state.value.agents.main!;
  s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...main, features: [...main.features, 'explorer', 'explorer.git', 'explorer.history', 'explorer.machines'] } } };
  s.calls.explorerSources.mockImplementation(() => Promise.resolve(rows()));
  const told = (kind: string): void => {
    const agent = s.state.value.agents.main!;
    const key = `${kind}:project:3`;
    s.state.value = { ...s.state.value, agents: { ...s.state.value.agents, main: { ...agent, panels: { ...agent.panels, [key]: (agent.panels[key] ?? 0) + 1 } } } };
  };
  return { ...s, told };
}

beforeEach(() => {
  localStorage.clear();
  chooseSource('project:3', FOLDER.id);
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('sources of files', () => {
  it('are told of a machine with its name and why it is not read', () => {
    expect(decodeSources({ items: [FOLDER, { ...GONE, why: 'offline', extra: 1 }, { ...MACHINE, why: 'else' }, { ...MACHINE, id: 'machine:x:project:3' }, { ...MACHINE, id: FOLDER.id }, { ...FOLDER, id: MACHINE.id }] }))
      .toEqual([FOLDER, GONE, MACHINE]);
    expect(decodeSources({ items: [{ ...MACHINE, holder: 'Ann (#2)' }, { ...MACHINE, holder: 7 }, { ...FOLDER, holder: 'x' }] })).toEqual([{ ...MACHINE, holder: 'Ann (#2)' }, MACHINE, FOLDER]);
    expect(contextOfSource(MACHINE.id)).toBe('project:3');
    const pane = { view: 'text' as const, source: MACHINE.id, path: 'src/a.ts' };
    expect(filePaneOf(paneOfFile(pane))).toEqual(pane);
    expect(filePaneOf('file:text:machine::project:3:/a')).toBeNull();
    expect(isPanel('files:project:3')).toBe(true);
  });

  it('are chosen once for the files and the commits, and kept', async () => {
    const s = session(() => [FOLDER, MACHINE, { ...MACHINE, id: 'machine:8:project:3', holder: 'Ann (#2)' }]);
    const files = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    const commits = mount(HistoryPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(files.findAll('[data-files-source] option').map(o => o.text())).toEqual(['Workspace', 'desk', 'desk — Ann (#2)']);
    expect(s.calls.explorerList.mock.calls.at(-1)![0]).toBe(FOLDER.id);
    s.calls.gitRepos.mockClear();

    await files.get('[data-files-source]').setValue(MACHINE.id);
    await flushPromises();
    expect(s.calls.explorerList.mock.calls.at(-1)![0]).toBe(MACHINE.id);
    expect(new Set(s.calls.gitRepos.mock.calls.map(c => c[0]))).toEqual(new Set([MACHINE.id]));
    expect(JSON.parse(localStorage.getItem(SOURCE_KEY)!)).toEqual({ 'project:3': MACHINE.id });
    files.unmount();
    commits.unmount();
  });

  it('keep a machine that went away, say so, and read it again when it is back', async () => {
    let rows = [FOLDER, MACHINE];
    const s = session(() => rows);
    chooseSource('project:3', MACHINE.id);
    const view = mount(FilesPanel, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(view.find('[data-files-why]').exists()).toBe(false);
    const shown = view.findAll('[data-tree-row]').length;
    expect(shown).toBeGreaterThan(0);

    rows = [FOLDER, GONE];
    s.told('machines');
    await flushPromises();
    expect(view.get('[data-files-why]').text()).toBe('desk — not connected');
    expect(view.findAll('[data-tree-row]')).toHaveLength(shown);
    expect((view.get('[data-files-source]').element as HTMLSelectElement).value).toBe(MACHINE.id);

    chooseSource('project:3', FOLDER.id);
    await flushPromises();
    expect(view.findAll('[data-files-source] option').map(o => (o.element as HTMLOptionElement).disabled)).toEqual([false, true]);
    view.unmount();
  });

  it('offer the commits beside a chat by the source chosen', async () => {
    const s = session(() => [FOLDER, MACHINE]);
    s.calls.gitRepos.mockImplementation((source: string) => Promise.resolve({ items: source === MACHINE.id ? [{ path: '', kind: 'repository' as const, branch: 'main', head: 'abc' }] : [], off: false, make: false }));
    const view = mount(ExplorerSide, { props: { session: s, context: 'project:3' }, global, attachTo: document.body });
    await flushPromises();
    expect(view.find('[data-side="commits"]').exists()).toBe(false);
    chooseSource('project:3', MACHINE.id);
    await flushPromises();
    expect(view.find('[data-side="commits"]').exists()).toBe(true);
    view.unmount();
  });
});
