// The panels of the console that are no chat: jobs, daemons, skills, MCP, subagents, browser tabs and machines, files and commits of one context. Each is kept in the
// layout as a pane whose «chat» is `<kind>:<context>` — `jobs:member:5`, `mcp:project:3`; a chat id never has this
// shape (`ws:…`).
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import type { BrowserAt } from '../protocol/browser.js';
import { isSourcePath } from '../protocol/explorer.js';
import { isHash } from '../protocol/git.js';
import { MAX_PANE } from '../protocol/windows.js';

export const PANE_KINDS = ['jobs', 'daemons', 'skills', 'mcp', 'subagents', 'browser', 'machines', 'files', 'commits'] as const;
export type PaneKind = (typeof PANE_KINDS)[number];

/** the key of the name of each kind of panel and its icon */
export const PANEL_TITLE: Record<PaneKind, string> = { jobs: 'jobs.title', daemons: 'daemons.title', skills: 'panes.skills', mcp: 'panes.mcp', subagents: 'subagents.title', browser: 'browserTabs.title', machines: 'machines.title', files: 'files.title', commits: 'commits.title' };
export const PANEL_ICON: Record<PaneKind, string> = { jobs: 'i-lucide-calendar-clock', daemons: 'i-lucide-cog', skills: 'i-lucide-book-open', mcp: 'i-lucide-plug', subagents: 'i-lucide-git-fork', browser: 'i-lucide-app-window', machines: 'i-lucide-monitor', files: 'i-lucide-folder-tree', commits: 'i-lucide-git-commit-horizontal' };

/**
 * What the server has to offer for a panel to be of use; without it the panel is not in the menu, and an open one says
 * that the service is off. Skills and MCP are of the core, their right is in the sections of management.
 * spec: brief/client-app.md#группы-возможностей (main repository)
 */
export const PANEL_NEEDS: Record<PaneKind, string | null> = { jobs: 'jobs', daemons: 'daemons', skills: null, mcp: null, subagents: 'subagents', browser: 'browser.tabs', machines: 'machines', files: 'explorer', commits: 'explorer.history' };

const PANE = /^(jobs|daemons|skills|mcp|subagents|browser|machines|files|commits):(member:\d{1,10}|global|project:\d{1,10})$/;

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

/** A file of a source on the screen: a pane `file:<view>:<source>:/<path>`, written one way for one file. */
export type FilePane = { view: 'text' | 'history'; source: string; path: string } | CommitPane | ComparePane;
/** A commit: the path is that of its repository, or of a file in it, which is then shown first. */
export type CommitPane = { view: 'commit'; hash: string; source: string; path: string };
/** What `to` got since it went its own way from `from`; the path is that of the repository, or of a file in it. */
export type ComparePane = { view: 'compare'; from: string; to: string; source: string; path: string };
const FILE = /^file:(text|history|commit\.[0-9a-f]{40,64}|compare\.[0-9a-f]{40,64}\.[0-9a-f]{40,64}):((?:sandbox|machine:\d{1,10}):(?:member:\d{1,10}|global|project:\d{1,10})):\/(.*)$/s;

/** The file of a pane; null — the pane is something else. */
export function filePaneOf(chat: unknown): FilePane | null {
  const m = typeof chat === 'string' && chat.length <= MAX_PANE ? FILE.exec(chat) : null;
  if (m === null) {
    return null;
  }
  const [view, source, path] = [m[1]!, m[2]!, m[3]!];
  if (view.startsWith('commit.')) {
    const hash = view.slice(7);
    return isHash(hash) && (path === '' || isSourcePath(path)) ? { view: 'commit', hash, source, path } : null;
  }
  if (view.startsWith('compare.')) {
    const [from, to] = view.slice(8).split('.');
    return isHash(from) && isHash(to) && (path === '' || isSourcePath(path)) ? { view: 'compare', from, to, source, path } : null;
  }
  return isSourcePath(path) ? { view: view as 'text' | 'history', source, path } : null;
}
export const paneOfFile = (f: FilePane): string => `file:${f.view === 'commit' ? 'commit.' + f.hash : f.view === 'compare' ? `compare.${f.from}.${f.to}` : f.view}:${f.source}:/${f.path}`;
/** The pane of a file after it, or a folder it is in, got another name; null — the pane is of something else. A commit keeps the name of its time. */
export function movedPane(pane: string, source: string, from: string, to: string): string | null {
  const f = filePaneOf(pane);
  if (f === null || (f.view !== 'text' && f.view !== 'history') || f.source !== source || (f.path !== from && !f.path.startsWith(from + '/'))) {
    return null;
  }
  return paneOfFile({ ...f, path: to + f.path.slice(from.length) });
}
export const nameOfPath = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Whether a pane is no chat: a panel, a file, or a file shown in a way this client does not know yet. */
export const isOwnPane = (chat: unknown): boolean => isPanel(chat) || (typeof chat === 'string' && chat.startsWith('file:'));

/** A file a tab of the browser downloaded goes the way of the files of a chat: a ticket, saving. */
export const chatOfTab = (at: BrowserAt): string => `tab!${at.context}!${at.profile}!${at.id}`;
export const tabOfChat = (chat: string): BrowserAt | null => {
  const m = /^tab!([a-z]+:\d{1,10})!([^!]{1,32})!([^!]{1,80})$/.exec(chat);
  return m === null ? null : { context: m[1]!, profile: m[2]!, id: m[3]! };
};

/** A source of files where a chat is asked for: its files go the way of the files of a chat (a ticket, saving). */
export const chatOfSource = (source: string, consent = false): string => (consent ? 'source!' : 'source:') + source;
export const sourceOfChat = (chat: string): { source: string; consent: boolean } | null =>
  (chat.startsWith('source:') || chat.startsWith('source!') ? { source: chat.slice(7), consent: chat[6] === '!' } : null);
