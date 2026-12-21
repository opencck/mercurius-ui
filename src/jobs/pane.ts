// A panel of jobs in the console: kept in the layout as a pane whose «chat» is `jobs:<context>`.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { paneKindOf } from '../panes/panes.js';

export const JOBS_PREFIX = 'jobs:';

export const isJobsPane = (chat: unknown): chat is string => paneKindOf(chat) === 'jobs';

/** The context of a panel of jobs: `member:5`, `global`, `project:3`. */
export const jobsContextOf = (chat: string): string => chat.slice(JOBS_PREFIX.length);
