import type { ManageRead, ManageView, Setting } from '../src/protocol/index.js';

// What a server would answer to the management reads, already decoded: for the stories and the tests.
const act = (id: string, label: string, command: string, over: Partial<ManageView['actions'][number]> = {}) =>
  ({ id, label, command, input: null, danger: false, confirm: '', ...over });

export function sampleManage(what: ManageRead): ManageView | { error: string } {
  switch (what.kind) {
    case 'project':
      return {
        title: 'Site',
        actions: [act('goal', 'Change the goal', '/project goal {value}', { input: { label: 'Goal', kind: 'text', placeholder: '' } })],
        blocks: [
          { title: 'Project', actions: [], rows: [{ title: 'Goal', detail: 'Ship the company site', state: null, actions: [] }, { title: 'Time zone', detail: 'Europe/Moscow', state: null, actions: [] }] },
          { title: 'Members', actions: [act('invite', 'Add a member', '/project invite {value}', { input: { label: 'Member', kind: 'text', placeholder: '@name' } })], rows: [
            { title: 'Ann', detail: 'own', state: null, actions: [] },
            { title: 'Bob', detail: 'write', state: null, actions: [act('remove', 'Remove', '/project remove 7', { danger: true })] },
          ] },
          { title: 'Jobs', actions: [], rows: [{ title: 'Daily report', detail: '0 9 * * *', state: 'on', actions: [act('pause', 'Pause', '/jobs pause 3')] }] },
        ],
      };
    case 'skills':
      return { title: 'Skills', actions: [act('add', 'Add a skill', '/skills add {value}', { input: { label: 'Address or name', kind: 'text', placeholder: '' } })], blocks: [{ title: 'Skills', actions: [], rows: [
        { title: 'deploy', detail: 'Rolls the site out · project', state: 'on', actions: [act('off', 'Turn off', '/skill deploy off')] },
        { title: 'pdf', detail: 'Reads and writes PDF · built-in', state: 'off', actions: [act('on', 'Turn on', '/skill pdf on')] },
      ] }] };
    case 'mcp':
      return { title: 'MCP', actions: [], blocks: [
        { title: 'Connected', actions: [], rows: [
          { title: 'github', detail: 'Tools: issues, pulls · Secrets: GITHUB_TOKEN', state: 'running', actions: [act('off', 'Disconnect', '/mcp off github', { danger: true })] },
          { title: 'notes', detail: 'spawn failed: exit 1', state: 'failed', actions: [act('restart', 'Restart', '/mcp restart notes')] },
        ] },
        { title: 'Available', actions: [], rows: [{ title: 'fetch', detail: 'Reads web pages', state: null, actions: [act('on', 'Connect', '/mcp on fetch')] }] },
      ] };
    case 'agent':
      return what.section === 'keys'
        ? { error: 'Only the owner of the agent may do this.' }
        : { title: 'Members', actions: [act('invite', 'Invite', '/roles invite {value}', { input: { label: 'Name', kind: 'text', placeholder: '' } })], blocks: [{ title: 'Members', actions: [], rows: [
          { title: 'Ann', detail: 'owner of the agent', state: null, actions: [] },
          { title: 'Bob', detail: 'member', state: null, actions: [act('role', 'Make admin', '/role 7 admin')] },
        ] }] };
  }
}

export const sampleSettings: Setting[] = [
  { key: 'model', group: 'models', kind: 'text', about: 'The model of the agent', value: 'anthropic/claude-sonnet', source: 'set' },
  { key: 'effort', group: 'models', kind: 'text', about: 'How hard the model thinks', value: 'medium', source: 'default' },
  { key: 'OPENROUTER_API_KEY', group: 'keys', kind: 'secret', about: 'Key of OpenRouter', value: 'set', source: 'env' },
];
