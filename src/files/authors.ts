// Who wrote the lines of a file, as words beside them: one at the first line of a run that came with one commit.
// spec: brief/client-app.md#авторы-строк (main repository)
import { t } from '../i18n.js';
import type { GitBlame } from '../protocol/index.js';
import { plainText } from './names.js';
import './words.js';

export type Aside = { text: string; title?: string; press?: boolean };

export function asidesOf(blame: GitBlame): Map<number, Aside> {
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'short' });
  const words = blame.commits.map((c): Aside => {
    const [author, on] = [plainText(c.author), day.format(new Date(c.at * 1000))];
    return { text: `${author} ${on}`, title: `${c.hash.slice(0, 8)} · ${author} · ${on}\n${plainText(c.subject)}`, press: true };
  });
  return new Map(blame.lines.map(([from, , which]) => [from - 1, words[which] ?? { text: t('git.authors.new') }]));
}

/** The commit that brought a line, from 0; null — it is in none yet. */
export function commitAt(blame: GitBlame, line: number): string | null {
  const run = blame.lines.find(([from, many]) => line >= from - 1 && line < from - 1 + many);
  return run === undefined ? null : blame.commits[run[2]]?.hash ?? null;
}
