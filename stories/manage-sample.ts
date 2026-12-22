import type { ManageRead, ManageView, ModelsBoard, ProjectPage, Setting } from '../src/protocol/index.js';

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

export const sampleBoard: ModelsBoard = {
  categories: [
    { category: 'cheap', setting: 'LLM_CHEAP_MODELS', models: [{ id: 'openrouter:google/gemini-flash', detail: '1000K · $0.1/$0.4' }] },
    { category: 'main', setting: 'LLM_MAIN_MODELS', models: [{ id: 'anthropic:claude-sonnet', detail: '200K · $3/$15' }, { id: 'openrouter:google/gemini-pro', detail: '1000K · $1.25/$10' }] },
    { category: 'strong', setting: 'LLM_STRONG_MODELS', models: [{ id: 'anthropic:claude-opus', detail: '200K · $15/$75' }] },
    { category: 'fallback', setting: 'LLM_FALLBACK_MODELS', models: [] },
    { category: 'suggest', setting: 'LLM_SUGGEST_MODELS', models: [] },
    { category: 'vision', setting: 'MEDIA_VISION_MODELS', models: [{ id: 'openrouter:google/gemini-flash', detail: '1000K · $0.1/$0.4' }] },
    { category: 'speech', setting: 'MEDIA_SPEECH_MODELS', models: [{ id: 'parakeet:unified-asr-0.6b', detail: '' }, { id: 'openrouter:openai/whisper', detail: '' }] },
    { category: 'voice', setting: 'MEDIA_AUDIO_GEN_MODELS', models: [{ id: 'openai:gpt-voice', detail: '' }] },
  ],
  roles: [{ role: 'cheap', model: 'openrouter:google/gemini-flash', by: 'list' }, { role: 'main', model: 'anthropic:claude-sonnet', by: 'list' }, { role: 'strong', model: 'anthropic:claude-opus', by: 'owner' }],
  history: [{ id: 7, role: 'main', model: 'openrouter:google/gemini-pro', at: 1_766_000_000 }],
  talk: { choice: null, now: 'parakeet:unified-asr-0.6b', options: ['parakeet:unified-asr-0.6b', 'nemotron:streaming'], speakers: true },
};

export const samplePage: ProjectPage = {
  id: 3, name: 'Site', goal: 'Ship the site', about: 'Shop on Vue', timezone: 'Europe/Moscow', status: 'active', quiet: null, level: 'Owner',
  edit: ['rename', 'brief', 'share', 'unshare', 'goal', 'status', 'timezone', 'quiet', 'grant_tool', 'revoke_tool', 'set_limit'],
  tools: { granted: ['web_search', 'run_command'], available: ['browser', 'git'] },
  limits: [{ key: 'max_turns', label: 'Steps in a run', value: '750' }, { key: 'daily_spend_usd', label: 'Spend a day, $', value: null }],
  members: [{ id: 1, name: 'Ann', access: 'own' }, { id: 7, name: 'Bob', access: 'write' }],
  people: [{ id: 9, name: 'Cid' }],
  places: [{ id: 'telegram:-100:5', kind: 'telegram', title: 'Team #5', mirror: true, mirrorCommand: 'telegram:-100#5' }, { id: 'ws:ws:c9', kind: 'ws', title: 'Design', mirror: false, mirrorCommand: 'ws:ws:c9' }],
  jobs: [{ title: 'Report', schedule: '0 9 * * *', state: 'on' }],
  actions: [],
};
