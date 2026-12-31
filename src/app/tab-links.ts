// A link to a tab of the agent's browser: `…startapp=tab_<context>_<tab>` of the Mini App or `/?tab=<tab>&ctx=<context>`
// of the web app, where the context is `p` — the person's own — or `c<project>`. The agent says how the addresses of its
// tabs begin (`tabLinks` of `app.hello`); whether the person may watch the tab it says when it is opened.
// spec: brief/internet.md#ссылка-на-вкладку (main repository)
import type { StartTab } from './viewer.js';

const CONTEXT = 'p|c[1-9]\\d{0,8}';
const PARAMETER = new RegExp(`^(${CONTEXT})_([a-z0-9]{1,40})$`);
const ADDRESS = new RegExp(`^([a-z0-9]{1,40})&ctx=(${CONTEXT})$`);

/** The tab a start parameter names after `tab_`; null — it names none. */
export function tabOfParameter(text: string): StartTab | null {
  const m = PARAMETER.exec(text);
  return m === null ? null : { place: m[1]!, tab: m[2]! };
}

/** The tab an address of this agent names; null — it is a link like any other. */
export function tabOfLink(url: string, beginnings: readonly string[]): StartTab | null {
  const start = beginnings.find(b => b !== '' && url.startsWith(b));
  if (start === undefined) {
    return null;
  }
  const rest = url.slice(start.length);
  const m = ADDRESS.exec(rest);
  return m === null ? tabOfParameter(rest) : { place: m[2]!, tab: m[1]! };
}

/** The context a link means for this person. */
export const contextOfPlace = (place: string, member: number): string => (place === 'p' ? 'member:' + String(member) : 'project:' + place.slice(1));
