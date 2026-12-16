import type { ChatContextItem } from '../protocol/index.js';

/** The mark of a kind of context: the member's own, the shared one of the owners, a project. */
export const contextIcon = (kind: ChatContextItem['kind']): string =>
  (kind === 'project' ? 'i-lucide-folder' : kind === 'global' ? 'i-lucide-globe' : 'i-lucide-user');
