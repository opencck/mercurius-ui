// The reads of the management sections: a project, its skills and MCP, the sections of the agent. Every answer is
// brought to one shape the client draws — blocks of rows with a state and actions — so the client knows no section
// and no syntax of commands: an action is the text of a command the server made, with `{value}` for what is typed.
// Everything is untrusted and bounded.
// spec: brief/client-app.md#чтения-разделов-управления (main repository)
import { bool, int, isObj, optStr, str, type Obj } from './guard.js';

/** `model` — a name of a model: picked from the catalog of its category or typed (spec: brief/models.md#списки-категорий-в-клиентском-приложении) */
export type InputKind = 'text' | 'multiline' | 'secret' | 'model';
export type ManageAction = {
  id: string;
  label: string;
  /** the command sent to the member's own chat; `{value}` is what was typed */
  command: string;
  /** `category` — of an input of a model: the catalog it is picked from */
  input: { label: string; kind: InputKind; placeholder: string; category?: string } | null;
  danger: boolean;
  /** a question asked before a dangerous action; '' — the general one */
  confirm: string;
};
export type ManageState = 'on' | 'off' | 'running' | 'stopped' | 'failed' | 'pending' | null;
export type ManageRow = { title: string; detail: string; state: ManageState; actions: ManageAction[] };
export type ManageBlock = { title: string; rows: ManageRow[]; actions: ManageAction[] };
export type ManageView = { title: string; blocks: ManageBlock[]; actions: ManageAction[] };

const MAX_ACTIONS = 20;
const MAX_ROWS = 500;
const MAX_BLOCKS = 20;
const TEXT = 2000;
const INPUTS: readonly InputKind[] = ['text', 'multiline', 'secret', 'model'];
const STATES: readonly NonNullable<ManageState>[] = ['on', 'off', 'running', 'stopped', 'failed', 'pending'];

/** An action; null — a broken one, left out. */
export function decodeAction(v: unknown): ManageAction | null {
  if (!isObj(v)) {
    return null;
  }
  const id = str(v.id, 100);
  const label = str(v.label, 200);
  const command = str(v.command, TEXT);
  // a command starts with "/": anything else would be a message to the agent
  if (id === null || label === null || command === null || !command.startsWith('/')) {
    return null;
  }
  let input: ManageAction['input'] = null;
  const raw = v.input;
  if (isObj(raw)) {
    const kind = INPUTS.find(k => k === raw.kind);
    const inLabel = str(raw.label, 200);
    const placeholder = optStr(raw.placeholder, 200);
    if (kind === undefined || inLabel === null || placeholder === undefined || !command.includes('{value}')) {
      return null;
    }
    const category = kind === 'model' ? str(raw.category, 20) : null;
    input = { label: inLabel, kind, placeholder: placeholder ?? '', ...(category !== null && /^[a-z]+$/.test(category) ? { category } : {}) };
  }
  const confirm = optStr(v.confirm, 500);
  return { id, label, command, input, danger: bool(v.danger) === true, confirm: confirm ?? '' };
}

export const decodeActions = (v: unknown): ManageAction[] =>
  (Array.isArray(v) ? v.slice(0, MAX_ACTIONS) : []).map(decodeAction).filter((a): a is ManageAction => a !== null);

const text = (v: unknown): string => {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return String(v);
  }
  return typeof v === 'string' ? v.slice(0, TEXT) : '';
};
/** the words a server uses for a state of a job or a module, brought to the states the client draws */
const ALIASES: Record<string, NonNullable<ManageState>> = { active: 'on', enabled: 'on', paused: 'off', disabled: 'off', done: 'stopped', error: 'failed' };
const stateOf = (v: unknown): ManageState =>
  STATES.find(s => s === v) ?? (typeof v === 'string' && Object.hasOwn(ALIASES, v) ? ALIASES[v]! : null);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.slice(0, MAX_ROWS).filter(isObj) : []);
const row = (title: string, detail: string, state: ManageState = null, actions: ManageAction[] = []): ManageRow => ({ title, detail, state, actions });
const block = (title: string, rows: ManageRow[], actions: ManageAction[] = []): ManageBlock => ({ title, rows, actions });

/** Every character the server reads as the end of a line (`\R`, and the Unicode line and paragraph separators). */
const BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/g;

/**
 * Command text with what was typed: one line, unless the input takes several — a typed line break would make a
 * second command or a message to the agent. Joined, not `replace`d: `$&` and the like in a password stay as typed.
 */
export function commandOf(a: ManageAction, value: string): string {
  if (a.input === null) {
    return a.command;
  }
  const typed = a.input.kind === 'multiline' ? value : value.replace(BREAKS, ' ');
  return a.command.split('{value}').join(typed.trim());
}

/** Commands whose text carries a value that must not be kept on the device (a secret, a code, a password). */
const CARRIERS = /^\s*\/(secret|set|claude|antigravity|gemini|export|import|project|apikey)(@\S+)?(\s|$)/i;

/** Whether a text may carry a secret: then it is kept neither in the drafts nor in the input history. */
// spec: brief/client-app.md#секрет-набранный-в-приложении (main repository) — секрет не остаётся на устройстве
export const mayCarrySecret = (text: string): boolean => text.split(BREAKS).some(line => CARRIERS.test(line));

/** The settings of a project as data, for the form of the client (`manage.project`). */
export interface ProjectPage {
  id: number;
  name: string;
  goal: string;
  about: string;
  timezone: string | null;
  status: string;
  quiet: string | null;
  /** the member's level: Read, Write, Full, Owner */
  level: string;
  /** what `project.edit` takes from this member */
  edit: string[];
  tools: { granted: string[]; available: string[] } | null;
  limits: { key: string; label: string; value: string | null }[];
  members: { id: number; name: string; access: string }[];
  /** who may be given access: for who may give it */
  people: { id: number; name: string }[];
  places: { id: string; kind: string; title: string; mirror: boolean | null; mirrorCommand: string | null }[];
  jobs: { title: string; schedule: string; state: ManageState }[];
  actions: ManageAction[];
}

const names = (v: unknown, max = 128): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '' && x.length <= max).slice(0, MAX_ROWS) : []);

/**
 * `manage.project` as the form of the client reads it; what is not of its shape is left out.
 *
 * spec: brief/client-app.md#параметры-проекта-в-управлении (main repository)
 */
export function decodeProjectPage(v: unknown): ProjectPage | null {
  if (!isObj(v) || str(v.name, 200) === null || typeof v.project !== 'number' || !Number.isSafeInteger(v.project) || v.project < 1) {
    return null;
  }
  const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.slice(0, MAX_ROWS).filter(isObj) : []);
  const tools = isObj(v.tools) ? { granted: names(v.tools.granted), available: names(v.tools.available) } : null;
  const mirrorCommand = (x: unknown): string | null => (typeof x === 'string' && /^[A-Za-z0-9_-]{1,20}:[A-Za-z0-9:_@.-]{1,120}(#[A-Za-z0-9._-]{1,64})?$/.test(x) ? x : null);
  return {
    id: v.project,
    name: text(v.name),
    goal: text(v.goal),
    about: text(v.about),
    timezone: typeof v.timezone === 'string' && v.timezone !== '' ? v.timezone.slice(0, 64) : null,
    status: text(v.status),
    quiet: typeof v.quiet === 'string' && v.quiet !== '' ? v.quiet.slice(0, 32) : null,
    level: text(v.level),
    edit: names(v.edit, 32),
    tools,
    limits: list(v.limits).flatMap(l => (typeof l.key === 'string' ? [{ key: l.key.slice(0, 40), label: text(l.label) || l.key.slice(0, 40), value: typeof l.value === 'string' ? l.value.slice(0, 40) : null }] : [])),
    members: list(v.members).flatMap(m => (typeof m.id === 'number' && Number.isSafeInteger(m.id) ? [{ id: m.id, name: text(m.name), access: text(m.access) }] : [])),
    people: list(v.people).flatMap(m => (typeof m.id === 'number' && Number.isSafeInteger(m.id) ? [{ id: m.id, name: text(m.name) }] : [])),
    places: list(v.places).map(p => ({ id: text(p.id), kind: text(p.kind), title: text(p.title), mirror: typeof p.mirror === 'boolean' ? p.mirror : null, mirrorCommand: mirrorCommand(p.mirrorCommand) })),
    jobs: list(v.jobs).map(j => ({ title: text(j.title), schedule: text(j.schedule), state: stateOf(j.state) })),
    actions: decodeActions(v.actions),
  };
}

/** `manage.project` → the settings of a project; `words` names the blocks in the member's language. */
export function decodeManageProject(v: unknown, words: (key: string) => string): ManageView | null {
  if (!isObj(v) || str(v.name, 200) === null) {
    return null;
  }
  const about = [
    row(words('manage.goal'), text(v.goal)),
    row(words('manage.about'), text(v.about)),
    row(words('manage.timezone'), text(v.timezone)),
  ].filter(r => r.detail !== '');
  return {
    title: text(v.name),
    actions: decodeActions(v.actions),
    blocks: [
      block(words('manage.project'), about),
      block(words('manage.policy'), list(v.policy).map(p => row(text(p.label) || text(p.key), text(p.value)))),
      block(words('manage.members'), list(v.members).map(m => row(text(m.name), text(m.access), null, decodeActions(m.actions)))),
      // spec: brief/channels.md#зеркало-места (main repository) — whether the place takes part in the mirror of the project
      block(words('manage.places'), list(v.places).map(p => row(text(p.title), text(p.kind) + (typeof p.mirror === 'boolean' ? ' · ' + words('manage.mirror') : ''), typeof p.mirror === 'boolean' ? (p.mirror ? 'on' : 'off') : null, decodeActions(p.actions)))),
      block(words('manage.jobs'), list(v.jobs).map(j => row(text(j.title), text(j.schedule), stateOf(j.state), decodeActions(j.actions)))),
    ].filter(b => b.rows.length > 0),
  };
}

/** The places of skills from the nearest: a block each in a project. `agent` — a server before the places were told. */
export const SKILL_PLACES = ['machine_project', 'project', 'machine', 'member', 'global', 'agent', 'builtin'] as const;

/**
 * `manage.skills` → the skills with where each comes from, whether it is on and the places a nearer one hides. In a
 * project a block for each place, from the nearest.
 */
export function decodeManageSkills(v: unknown, words: (key: string) => string, project = false): ManageView | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  const names = (x: unknown): string => (Array.isArray(x) ? x.slice(0, 8).filter((n): n is string => typeof n === 'string').map(n => n.slice(0, 120)).join(', ') : '');
  const items = list(v.items).map((s) => {
    const source = text(s.source);
    const shadows = names(s.shadows);
    const detail = [
      text(s.about),
      project ? '' : source === '' ? '' : words('manage.source.' + source),
      shadows === '' ? '' : words('manage.shadows') + ': ' + shadows,
    ].filter(x => x !== '').join(' · ');
    const enabled = bool(s.enabled);
    return { source, here: bool(s.here) === true, row: row(text(s.name), detail, enabled === null ? null : enabled ? 'on' : 'off', decodeActions(s.actions)) };
  });
  if (!project) {
    return { title: words('manage.skills'), actions: decodeActions(v.actions), blocks: [block(words('manage.skills'), items.map(i => i.row))] };
  }
  // spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — откуда скилл: a block for each place.
  // In a project its own skills are managed; those of other places are shown there and switched for this project alone,
  // where the server can do so (`here`)
  const known = new Set<string>(SKILL_PLACES);
  const blocks = SKILL_PLACES.map(place => block(
    words('manage.place.' + place),
    items.filter(i => (known.has(i.source) ? i.source : 'agent') === place)
      .map(i => (place === 'project' ? i.row : { ...i.row, actions: i.row.actions.filter(a => a.id === 'skill_show' || (i.here && (a.id === 'skill_on' || a.id === 'skill_off'))) })),
  )).filter(b => b.rows.length > 0);
  return { title: words('manage.skills.project'), actions: decodeActions(v.actions), blocks };
}

/** A skill opened to be read: its text with the names of its files, or one file of it. */
export interface SkillPage {
  text: string;
  /** the fields of its header beside the name: what it needs, its license */
  header: string;
  files: string[];
  size: number;
  /** a file that is not a text, or is too big: named, not shown */
  binary: boolean;
}

// spec: brief/client-app.md#просмотр-скилла (main repository)
export function decodeSkillPage(v: unknown): SkillPage | null {
  if (!isObj(v) || typeof v.text !== 'string') {
    return null;
  }
  return {
    text: v.text,
    header: text(v.header),
    files: Array.isArray(v.files) ? v.files.filter((f): f is string => typeof f === 'string' && f !== '').slice(0, 1000) : [],
    size: int(v.size) ?? 0,
    binary: bool(v.binary) ?? false,
  };
}

/** The places of MCP connections from the nearest: a block each. `other` — a server that names no place. */
export const MCP_PLACES = ['machine_project', 'project', 'machine', 'member', 'global', 'other'] as const;

/**
 * `manage.mcp` → the connected servers (state, error, tools, names of secrets) by the place each comes from, and the
 * installed ones that can be connected.
 */
export function decodeManageMcp(v: unknown, words: (key: string) => string): ManageView | null {
  if (!isObj(v) || !Array.isArray(v.items)) {
    return null;
  }
  const names = (x: unknown): string => (Array.isArray(x) ? x.slice(0, 100).filter((n): n is string => typeof n === 'string').map(n => n.slice(0, 100)).join(', ') : '');
  const rows = list(v.items).map((m) => {
    const parts = [
      text(m.about),
      text(m.error),
      names(m.tools) === '' ? '' : words('manage.tools') + ': ' + names(m.tools),
      names(m.secrets) === '' ? '' : words('manage.secrets') + ': ' + names(m.secrets),
      bool(m.pending) === true ? words('manage.waitsApproval') : '',
    ];
    return { source: text(m.source), row: row(text(m.name), parts.filter(p => p !== '').join(' · '), stateOf(m.state), decodeActions(m.actions)) };
  });
  // spec: brief/client-app.md#задания-и-службы-в-приложении (main repository) — откуда MCP: a block for each place
  const known = new Set<string>(MCP_PLACES);
  const places = MCP_PLACES.map(place => block(
    words('manage.mcpPlace.' + place),
    rows.filter(r => (known.has(r.source) ? r.source : 'other') === place).map(r => r.row),
  )).filter(b => b.rows.length > 0);
  const available = list(v.available).map(m => row(text(m.name), text(m.about), null, decodeActions(m.actions)));
  return {
    title: words('manage.mcp'),
    actions: decodeActions(v.actions),
    // an empty block says there are none connected; the available ones when there are some
    blocks: [...(places.length > 0 ? places : [block(words('manage.connected'), [])]), ...(available.length > 0 ? [block(words('manage.available'), available)] : [])],
  };
}

/** `manage.agent` → a section of the agent, already in blocks of rows. */
export function decodeManageAgent(v: unknown): ManageView | null {
  if (!isObj(v) || !Array.isArray(v.blocks)) {
    return null;
  }
  const blocks = v.blocks.slice(0, MAX_BLOCKS).filter(isObj).map(b => block(
    text(b.title),
    list(b.rows).map(r => row(text(r.title), text(r.detail), stateOf(r.state), decodeActions(r.actions))),
    decodeActions(b.actions),
  ));
  return { title: text(v.title), blocks, actions: decodeActions(v.actions) };
}

/** The sections of the agent the member may open, in the order they are shown. */
export const AGENT_SECTIONS = ['skills', 'mcp', 'settings', 'members', 'machines', 'jobs', 'models', 'spend', 'modules', 'keys', 'version'] as const;
export type AgentSection = (typeof AGENT_SECTIONS)[number];

export const decodeSections = (v: unknown): AgentSection[] =>
  Array.isArray(v) ? AGENT_SECTIONS.filter(s => v.includes(s)) : [];

/** A model reference as the agent names it, safe to put in a command. */
export const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/;

/** The models of the agent for the section «Модели» (`manage.models`). */
export interface ModelsBoard {
  categories: { category: string; setting: string; models: { id: string; detail: string }[] }[];
  roles: { role: string; model: string; by: string }[];
  history: { id: number; role: string; model: string; at: number }[];
  /** the model of a live conversation: named (null — the agent's choice), taken now, the stream models; the voices */
  talk: { choice: string | null; now: string | null; options: string[]; speakers: boolean } | null;
}

const modelId = (v: unknown): string | null => (typeof v === 'string' && MODEL_ID.test(v) ? v : null);
const short = (v: unknown, max = 100): string => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * The answer of `manage.models`: what is not of its shape is left out — a model whose name could change a command is
 * not shown, so no action is made of it.
 *
 * spec: brief/client-app.md#раздел-модели (main repository)
 */
export function decodeModelsBoard(v: unknown): ModelsBoard | null {
  if (typeof v !== 'object' || v === null) {
    return null;
  }
  const o = v as Record<string, unknown>;
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, MAX_ROWS) : []);
  const categories = list(o.categories).flatMap((c) => {
    const r = c as { category?: unknown; setting?: unknown; models?: unknown } | null;
    if (typeof r?.category !== 'string' || !/^[a-z]{1,20}$/.test(r.category)) {
      return [];
    }
    const models = list(r.models).flatMap((m) => {
      const id = modelId((m as { id?: unknown } | null)?.id);
      return id === null ? [] : [{ id, detail: short((m as { detail?: unknown }).detail) }];
    });
    return [{ category: r.category, setting: short(r.setting, 64), models }];
  });
  const roles = list(o.roles).flatMap((x) => {
    const r = x as { role?: unknown; model?: unknown; by?: unknown } | null;
    return typeof r?.role === 'string' && typeof r.model === 'string' ? [{ role: short(r.role, 20), model: short(r.model, 200), by: short(r.by, 100) }] : [];
  });
  const history = list(o.history).flatMap((x) => {
    const r = x as { id?: unknown; role?: unknown; model?: unknown; at?: unknown } | null;
    return typeof r?.id === 'number' && Number.isInteger(r.id) && r.id > 0 && typeof r.at === 'number'
      ? [{ id: r.id, role: short(r.role, 20), model: short(r.model, 200), at: r.at }] : [];
  });
  const t = o.talk as { choice?: unknown; now?: unknown; options?: unknown; speakers?: unknown } | null | undefined;
  const talk = typeof t === 'object' && t !== null
    ? { choice: modelId(t.choice), now: modelId(t.now), options: list(t.options).flatMap(x => (modelId(x) === null ? [] : [x as string])), speakers: t.speakers !== false }
    : null;
  return { categories, roles, history, talk };
}

/** A positive project id or null — no project. */
export const projectParam = (project: number | null): { project: number | null } => ({ project: project === null ? null : int(project, 1) });

/** The settings of the agent as a section: by group, the value (a secret — only whether it is set), and `/set` to change. */
export function settingsView(settings: { key: string; group: string; kind: string; about: string; value: string; source: string }[], words: (key: string) => string): ManageView {
  const groups = new Map<string, ManageRow[]>();
  for (const s of settings.slice(0, MAX_ROWS)) {
    const secret = s.kind === 'secret';
    const detail = [s.about, (secret ? words('manage.secretSet') + ': ' : '') + s.value, s.source].filter(x => x !== '').join(' · ');
    const change: ManageAction = {
      id: 'set', label: words('manage.change'), command: `/set ${s.key} {value}`, danger: false, confirm: '',
      input: { label: s.key, kind: secret ? 'secret' : 'text', placeholder: '' },
    };
    groups.set(s.group, [...(groups.get(s.group) ?? []), row(s.key, detail, null, [change])]);
  }
  return { title: words('manage.settings'), actions: [], blocks: [...groups].map(([g, rows]) => block(g, rows)) };
}
