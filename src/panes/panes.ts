// The panels of the console that are no chat: jobs, daemons, skills, MCP, subagents, browser tabs and machines of one context. Each is kept in the
// layout as a pane whose «chat» is `<kind>:<context>` — `jobs:member:5`, `mcp:project:3`; a chat id never has this
// shape (`ws:…`).
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
export const PANE_KINDS = ['jobs', 'daemons', 'skills', 'mcp', 'subagents', 'browser', 'machines'] as const;
export type PaneKind = (typeof PANE_KINDS)[number];

/** the key of the name of each kind of panel and its icon */
export const PANEL_TITLE: Record<PaneKind, string> = { jobs: 'jobs.title', daemons: 'daemons.title', skills: 'panes.skills', mcp: 'panes.mcp', subagents: 'subagents.title', browser: 'browserTabs.title', machines: 'machines.title' };
export const PANEL_ICON: Record<PaneKind, string> = { jobs: 'i-lucide-calendar-clock', daemons: 'i-lucide-cog', skills: 'i-lucide-book-open', mcp: 'i-lucide-plug', subagents: 'i-lucide-git-fork', browser: 'i-lucide-app-window', machines: 'i-lucide-monitor' };

const PANE = /^(jobs|daemons|skills|mcp|subagents|browser|machines):(member:\d{1,10}|global|project:\d{1,10})$/;

/** The kind of a panel, or null — the pane is a chat. */
export const paneKindOf = (chat: unknown): PaneKind | null => {
  const m = typeof chat === 'string' ? PANE.exec(chat) : null;
  return m === null ? null : (m[1] as PaneKind);
};

export const isPanel = (chat: unknown): chat is string => paneKindOf(chat) !== null;

/** The context of a panel: `member:5`, `global`, `project:3`. */
export const paneContextOf = (chat: string): string => chat.slice(chat.indexOf(':') + 1);

export const paneOf = (kind: PaneKind, context: string): string => kind + ':' + context;

/** The project of a context, or null. */
export const projectOfContext = (context: string): number | null => (context.startsWith('project:') ? Number(context.slice(8)) : null);
